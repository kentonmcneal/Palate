import { __resetUsernameGate, setUsernameGateAccount } from '../username-gate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { confirmVisitById, declineVisitById, drainConfirmQueue } from '../passive-confirm';
import { saveVisit, recordPromptDecision } from '../visits';
import { track } from '../analytics';
import { captureError } from '../observability';
jest.mock('../analytics',()=>({track:jest.fn()}));
jest.mock('../observability',()=>({captureError:jest.fn()}));
jest.mock('../passive-inbox-sync',()=>({mirrorInbox:jest.fn(),hydrateInboxIfEmpty:jest.fn()}));
jest.mock('../passive-digest',()=>({scheduleDigest:jest.fn()}));
jest.mock('../visits',()=>({saveVisit:jest.fn(),recordPromptDecision:jest.fn(),recentlyPrompted:jest.fn(),placeRefusals:jest.fn(),shouldDemote:jest.fn()}));
jest.mock('expo-notifications',()=>({}));
const KEY='palate.passive.confirmQueue';
const row=()=>({kind:'confirm',placeId:'old',name:'Old',queuedAt:Date.now()});
beforeEach(async()=>{__resetUsernameGate();setUsernameGateAccount("A");jest.restoreAllMocks();jest.clearAllMocks();await AsyncStorage.clear();(saveVisit as jest.Mock).mockRejectedValue(Error('offline'));});
afterEach(()=>jest.restoreAllMocks());
for(const raw of ['{','{}','',JSON.stringify([{...row(),kind:'unknown'}]),JSON.stringify([{...row(),queuedAt:'bad'}])]) {
 test(`drain preserves invalid bytes ${raw}`,async()=>{
  await AsyncStorage.setItem(KEY,raw);
  if(raw==='')jest.spyOn(AsyncStorage,'getItem').mockResolvedValueOnce('');
  const remove=jest.spyOn(AsyncStorage,'removeItem');
  await expect(drainConfirmQueue()).rejects.toThrow();expect(remove).not.toHaveBeenCalled();expect(saveVisit).not.toHaveBeenCalled();
  if(raw!=='')expect(await AsyncStorage.getItem(KEY)).toBe(raw);
 });
 test(`enqueue cannot overwrite invalid bytes ${raw}`,async()=>{
  await AsyncStorage.setItem(KEY,raw);
  if(raw==='')jest.spyOn(AsyncStorage,'getItem').mockResolvedValueOnce('');
  const write=jest.spyOn(AsyncStorage,'setItem');write.mockClear();
  await expect(confirmVisitById({placeId:'new'})).resolves.toBe(false);
  expect(write).not.toHaveBeenCalled();expect(captureError).toHaveBeenCalled();
  expect(track).not.toHaveBeenCalledWith('confirm_action_queued',expect.anything());
 });
}
test('unavailable read preserves pending bytes and recovery appends',async()=>{
 const raw=JSON.stringify([row()]);await AsyncStorage.setItem(KEY,raw);
 jest.spyOn(AsyncStorage,'getItem').mockRejectedValueOnce(Error('disk'));
 await expect(confirmVisitById({placeId:'new'})).resolves.toBe(false);
 expect(await AsyncStorage.getItem(KEY)).toBe(raw);
 await confirmVisitById({placeId:'new'});
 expect(JSON.parse((await AsyncStorage.getItem(KEY))!).map((a:any)=>a.placeId)).toEqual(['old','new']);
});
test('failed queue write does not claim durable retry',async()=>{
 jest.spyOn(AsyncStorage,'setItem').mockRejectedValueOnce(Error('disk full'));
 await expect(confirmVisitById({placeId:'new'})).resolves.toBe(false);
 expect(track).not.toHaveBeenCalledWith('confirm_action_queued',expect.anything());
 expect(captureError).toHaveBeenCalled();
});

test('decline failure cannot overwrite a corrupt queue or claim durable retry',async()=>{
 await AsyncStorage.setItem(KEY,'{');(recordPromptDecision as jest.Mock).mockRejectedValueOnce(Error('offline'));
 await expect(declineVisitById({placeId:'new'})).resolves.toBe(false);
 expect(await AsyncStorage.getItem(KEY)).toBe('{');
 expect(track).not.toHaveBeenCalledWith('confirm_action_queued',expect.anything());
 expect(captureError).toHaveBeenCalled();
});

test('foreign and legacy actions are retained without execution',async()=>{
 const raw=JSON.stringify([{...row(),ownerId:'B'},row()]);await AsyncStorage.setItem(KEY,raw);
 expect(await drainConfirmQueue()).toBe(0);expect(saveVisit).not.toHaveBeenCalled();expect(await AsyncStorage.getItem(KEY)).toBe(raw);
});
test('new failed action records its initiating owner',async()=>{await confirmVisitById({placeId:'new'});expect(JSON.parse((await AsyncStorage.getItem(KEY))!)[0].ownerId).toBe('A');});
test('account change during failed save never queues under replacement account',async()=>{
 (saveVisit as jest.Mock).mockImplementationOnce(async()=>{setUsernameGateAccount('B');throw Error('offline')});
 expect(await confirmVisitById({placeId:'new'})).toBe(false);expect(await AsyncStorage.getItem(KEY)).toBeNull();
});
test('mixed queue executes only current owner and retains foreign and legacy rows',async()=>{
 const foreign={...row(),ownerId:'B',placeId:'foreign'},legacy={...row(),placeId:'legacy'};
 await AsyncStorage.setItem(KEY,JSON.stringify([{...row(),ownerId:'A',placeId:'mine'},foreign,legacy]));
 (saveVisit as jest.Mock).mockResolvedValueOnce({id:'saved'});(recordPromptDecision as jest.Mock).mockResolvedValue(undefined);
 expect(await drainConfirmQueue()).toBe(1);
 expect(saveVisit).toHaveBeenCalledTimes(1);expect(saveVisit).toHaveBeenCalledWith(expect.objectContaining({googlePlaceId:'mine'}));
 expect(JSON.parse((await AsyncStorage.getItem(KEY))!)).toEqual([foreign,legacy]);
});
test('A-B-A while reading queue cannot take or execute its rows',async()=>{
 const raw=JSON.stringify([{...row(),ownerId:'A'}]);await AsyncStorage.setItem(KEY,raw);
 jest.spyOn(AsyncStorage,'getItem').mockImplementationOnce(async()=>{setUsernameGateAccount('B');setUsernameGateAccount('A');return raw});
 await expect(drainConfirmQueue()).rejects.toThrow(/Account changed/);
 expect(saveVisit).not.toHaveBeenCalled();expect(await AsyncStorage.getItem(KEY)).toBe(raw);
});
