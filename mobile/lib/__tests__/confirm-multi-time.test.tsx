import React from 'react';
import Screen from '../../app/confirm-multi';
import { saveVisit, recordPromptDecision } from '../visits';
import { confirmationTime } from '../confirmation-time';
import { removeFromInbox } from '../passive-confirm';
import { __resetUsernameGate, setUsernameGateAccount } from '../username-gate';
const {create,act}=require('react-test-renderer');
const mockBack=jest.fn();
jest.mock('expo-router',()=>({useRouter:()=>({back:mockBack,replace:jest.fn()}),useLocalSearchParams:()=>({place_id:'a',name:'Cafe A',inbox_id:'inbox-1',alternates:JSON.stringify([{google_place_id:'b',name:'Cafe B'},{google_place_id:'c',name:'Cafe C'}])})}));
jest.mock('react-native',()=>Object.create(jest.requireActual('react-native'),Object.getOwnPropertyDescriptors({View:'View',ScrollView:'ScrollView',Pressable:'Pressable',StyleSheet:{create:(x:any)=>x},Alert:{alert:jest.fn()}})));
jest.mock('react-native-safe-area-context',()=>({SafeAreaView:'SafeAreaView'}));
jest.mock('../../components/Text',()=>({Text:'Text'}));
jest.mock('../../components/Button',()=>({Button:'Button',Spacer:'Spacer'}));
jest.mock('../../components/VisitCelebration',()=>({VisitCelebration:'VisitCelebration'}));
jest.mock('../../theme',()=>({colors:{},spacing:{},type:{},radius:{}}));
jest.mock('../visits',()=>({saveVisit:jest.fn(),recordPromptDecision:jest.fn(async()=>{})}));
jest.mock('../confirmation-time',()=>({confirmationTime:jest.fn()}));
jest.mock('../passive-confirm',()=>({removeFromInbox:jest.fn(async()=>{}),stopOf:jest.fn(async()=>({lat:1,lng:2}))}));
jest.mock('../analytics',()=>({track:jest.fn()}));
jest.mock('../haptics',()=>({triggerHapticSelection:jest.fn(),triggerHapticSuccess:jest.fn()}));
const WHEN=new Date('2026-09-20T10:00:00Z');
let tree:any;
async function select(name:string){await act(async()=>tree.root.findAllByType('Pressable').find((p:any)=>p.props.accessibilityLabel===name).props.onPress());}
function saveButton(){return tree.root.findAllByType('Button').find((b:any)=>/^Log /.test(b.props.title)).props.onPress;}
async function save(){await act(async()=>saveButton()());}
beforeEach(async()=>{jest.useFakeTimers();jest.setSystemTime(new Date('2026-09-20T18:00:00Z'));jest.clearAllMocks();__resetUsernameGate();setUsernameGateAccount('A');(confirmationTime as jest.Mock).mockResolvedValue(WHEN);(saveVisit as jest.Mock).mockImplementation(async({googlePlaceId}:any)=>({id:`visit-${googlePlaceId}`,isFirstVisit:false}));await act(async()=>{tree=create(<Screen/>)});await select('Cafe A');await select('Cafe B');});
afterEach(async()=>{await act(async()=>tree.unmount());jest.clearAllTimers();jest.useRealTimers();});
test('delayed multi confirmation preserves encounter time for selected venues only',async()=>{
 await save();expect(saveVisit).toHaveBeenCalledTimes(2);
 expect(saveVisit).toHaveBeenNthCalledWith(1,expect.objectContaining({googlePlaceId:'a',visitedAt:WHEN,source:'auto'}));
 expect(saveVisit).toHaveBeenNthCalledWith(2,expect.objectContaining({googlePlaceId:'b',visitedAt:WHEN,source:'auto'}));
 expect(recordPromptDecision).toHaveBeenCalledWith('a','confirmed',{lat:1,lng:2});
 expect(recordPromptDecision).toHaveBeenCalledWith('b','confirmed',{lat:1,lng:2});
 expect(recordPromptDecision).not.toHaveBeenCalledWith('c',expect.anything(),expect.anything());
 expect((recordPromptDecision as jest.Mock).mock.calls.every(c=>c[1]==='confirmed')).toBe(true);
});
test('partial failure retry saves only unfinished venue with original timestamp',async()=>{
 (saveVisit as jest.Mock).mockResolvedValueOnce({id:'visit-a'}).mockRejectedValueOnce(Error('offline')).mockResolvedValue({id:'visit-b'});
 await save();expect(removeFromInbox).not.toHaveBeenCalled();
 jest.setSystemTime(new Date('2026-09-21T18:00:00Z'));
 // Any fresh resolution would be a different encounter: retry must retain its facts.
 (confirmationTime as jest.Mock).mockResolvedValue(new Date('2026-09-21T10:00:00Z'));
 await save();
 expect((saveVisit as jest.Mock).mock.calls.map(([a])=>a.googlePlaceId)).toEqual(['a','b','b']);
 expect((saveVisit as jest.Mock).mock.calls.every(([a])=>a.visitedAt.getTime()===WHEN.getTime())).toBe(true);
 expect(removeFromInbox).toHaveBeenCalledWith('inbox-1');
});
test('rapid save taps start one batch',async()=>{
 let release:any;(saveVisit as jest.Mock).mockImplementationOnce(()=>new Promise(resolve=>{release=resolve}));
 const handler=saveButton();let first:any,second:any;
 await act(async()=>{first=handler();second=handler()});expect(saveVisit).toHaveBeenCalledTimes(1);
 await act(async()=>{release({id:'visit-a'});await Promise.all([first,second])});
 expect((saveVisit as jest.Mock).mock.calls.map(([a])=>a.googlePlaceId)).toEqual(['a','b']);
});
test('unavailable encounter facts save nothing and retain inbox entry',async()=>{
 (confirmationTime as jest.Mock).mockRejectedValue(Error('Original encounter unavailable'));
 await save();expect(saveVisit).not.toHaveBeenCalled();expect(removeFromInbox).not.toHaveBeenCalled();expect(recordPromptDecision).not.toHaveBeenCalled();
});
test('account switch during a partial save cannot continue into another account',async()=>{
 (saveVisit as jest.Mock).mockImplementationOnce(async()=>{setUsernameGateAccount('B');setUsernameGateAccount('A');return{id:'visit-a'}});
 await save();expect(saveVisit).toHaveBeenCalledTimes(1);expect(recordPromptDecision).not.toHaveBeenCalled();expect(removeFromInbox).not.toHaveBeenCalled();
 await save();expect(saveVisit).toHaveBeenCalledTimes(1);
});
