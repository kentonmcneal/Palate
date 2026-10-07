import AsyncStorage from '@react-native-async-storage/async-storage';
import {drainNativeVisits,clearQueuedVisits} from '../passive-capture';
import {processPendingVisits} from '../passive-runner';
import {PalateVisitMonitor} from '../../modules/palate-visit-monitor';
import {resolveVenue} from '../passive-pipeline';
jest.mock('@react-native-async-storage/async-storage',()=>{const m=new Map();return{__esModule:true,default:{getItem:jest.fn(async(k:string)=>m.get(k)??null),setItem:jest.fn(async(k:string,v:string)=>{m.set(k,v)}),removeItem:jest.fn(async(k:string)=>{m.delete(k)}),clear:async()=>m.clear()}}});
jest.mock('../../modules/palate-visit-monitor',()=>({isVisitMonitorAvailable:true,logDetectorNote:jest.fn(),PalateVisitMonitor:{getPendingVisits:jest.fn(),clearVisits:jest.fn()}}));
jest.mock('../flags',()=>({isFlagEnabled:async()=>true,readFlag:async()=>true}));
jest.mock('../analytics',()=>({track:jest.fn()}));
jest.mock('../observability',()=>({breadcrumb:jest.fn()}));
jest.mock('../passive-pipeline',()=>({qualifyVisit:async()=>({ok:true,dwellMin:10}),recordForClustering:async()=>{},resolveVenue:jest.fn(async()=>({candidates:[{name:'Synthetic cafe'}]}))}));
jest.mock('../passive-confirm',()=>({notifyOrInbox:async()=> 'inboxed-digest'}));
const KEY='palate.passiveCapture.queue',native=PalateVisitMonitor!;
const raw=(id:string)=>({id,lat:40,lng:-74,horizontalAccuracy:10,arrivalAt:1000,departureAt:601000,capturedAt:601000,source:'stop' as const});
const defer=()=>{let resolve!:(x?:any)=>void;const promise=new Promise<any>(r=>resolve=r);return{promise,resolve}};
const ticks=async()=>{for(let i=0;i<60;i++)await Promise.resolve()};
let disk:any[]=[];const set=(AsyncStorage.setItem as jest.Mock).getMockImplementation();
const get=(AsyncStorage.getItem as jest.Mock).getMockImplementation();
const remove=(AsyncStorage.removeItem as jest.Mock).getMockImplementation();
beforeEach(async()=>{await AsyncStorage.clear();jest.clearAllMocks();(AsyncStorage.getItem as jest.Mock).mockImplementation(get);(AsyncStorage.removeItem as jest.Mock).mockImplementation(remove);(AsyncStorage.setItem as jest.Mock).mockImplementation(set);disk=[raw('a')];(native.getPendingVisits as jest.Mock).mockImplementation(()=>disk.slice());(native.clearVisits as jest.Mock).mockImplementation((ids:string[])=>{disk=disk.filter(v=>!ids.includes(v.id))})});
async function heldWrite(){const entered=defer(),release=defer();(AsyncStorage.setItem as jest.Mock).mockImplementationOnce(async(k,v)=>{entered.resolve();await release.promise;await set(k,v)});const first=drainNativeVisits();await entered.promise;return{first,release}}

test('clear holds its slot: later drain snapshots native only after deletion', async () => {
  await AsyncStorage.setItem(KEY, JSON.stringify([raw('old')]));
  const entered=defer(), release=defer();
  (AsyncStorage.removeItem as jest.Mock).mockImplementationOnce(async k=>{entered.resolve(); await release.promise; return remove(k)});
  const clearing=clearQueuedVisits(); await entered.promise;
  const draining=drainNativeVisits(); await ticks();
  const snapshotsWhileBlocked=(native.getPendingVisits as jest.Mock).mock.calls.length;
  release.resolve(); await Promise.all([clearing,draining]);
  expect(snapshotsWhileBlocked).toBe(0);
  expect(JSON.parse((await get(KEY))!)).toEqual([raw('a')]);
});

test('failed clear rejects only its caller; waiting drain retains the previous queue', async () => {
  await set(KEY,JSON.stringify([raw('old')]));
  const entered=defer(),release=defer(),failure=new Error('remove unavailable');
  (AsyncStorage.removeItem as jest.Mock).mockImplementationOnce(async()=>{entered.resolve();await release.promise;throw failure});
  const clear=clearQueuedVisits().catch(e=>e);await entered.promise;
  const drain=drainNativeVisits();await ticks();release.resolve();
  expect(await clear).toBe(failure);
  expect(await drain).toEqual([raw('old'),raw('a')]);
  expect(await get(KEY)).toBe(JSON.stringify([raw('old'),raw('a')]));
});

test('failed strict read owns error and releases the next drain without premature acknowledgement', async () => {
  const entered=defer(),release=defer(),failure=new Error('read unavailable');
  (AsyncStorage.getItem as jest.Mock).mockImplementationOnce(async()=>{entered.resolve();await release.promise;throw failure});
  const first=drainNativeVisits().catch(e=>e);await entered.promise;
  disk.push(raw('b'));const second=drainNativeVisits();await ticks();
  const clearsBeforeFailure=(native.clearVisits as jest.Mock).mock.calls.length;
  release.resolve();expect(await first).toBe(failure);await second;
  expect(clearsBeforeFailure).toBe(0);
  expect(await get(KEY)).toBe(JSON.stringify([raw('a'),raw('b')]));
});

test('synchronous native snapshot error rejects first promise and releases next drain', async () => {
  const failure=new Error('native read');
  (native.getPendingVisits as jest.Mock).mockImplementationOnce(()=>{throw failure});
  const first=drainNativeVisits().catch(e=>e),second=drainNativeVisits();
  expect(await first).toBe(failure);expect(await second).toEqual([raw('a')]);
  expect(native.clearVisits).toHaveBeenCalledTimes(1);
});

test('drain-clear-drain respects invocation order and captures a later distinct native ID', async () => {
  const {first,release}=await heldWrite();
  const clear=clearQueuedVisits();disk.push(raw('b'));const third=drainNativeVisits();
  await ticks();release.resolve();const [one,,three]=await Promise.all([first,clear,third]);
  expect(one).toEqual([raw('a')]);expect(three).toEqual([raw('b')]);
  expect(await get(KEY)).toBe(JSON.stringify([raw('b')]));expect(disk).toEqual([]);
});

test('failed drain followed by clear does not acknowledge native or poison following recovery', async () => {
  const entered=defer(),release=defer(),failure=new Error('save unavailable');
  (AsyncStorage.setItem as jest.Mock).mockImplementationOnce(async()=>{entered.resolve();await release.promise;throw failure});
  const first=drainNativeVisits().catch(e=>e);await entered.promise;
  const clear=clearQueuedVisits();await ticks();release.resolve();
  expect(await first).toBe(failure);await clear;
  expect(native.clearVisits).not.toHaveBeenCalled();expect(await get(KEY)).toBeNull();
  expect(await drainNativeVisits()).toEqual([raw('a')]);expect(resolveVenue).not.toHaveBeenCalled();
});

test('native ID-wide clear still loses same-ID revision: explicit unchanged limitation', async () => {
  const {first,release}=await heldWrite();
  disk=[{...raw('a'),departureAt:1201000}];release.resolve();await first;
  expect(disk).toEqual([]);
  expect(await get(KEY)).toBe(JSON.stringify([raw('a')]));
});
