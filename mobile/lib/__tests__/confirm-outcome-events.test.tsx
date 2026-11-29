import React from 'react';
import Screen from '../../app/confirm-visit';
import { saveVisit, recordPromptDecision } from '../visits';
import { track } from '../analytics';
import { __resetUsernameGate, setUsernameGateAccount } from '../username-gate';
import { getInboxReadResult, removeFromInbox } from '../passive-confirm';
const { create, act } = require('react-test-renderer');
const mockBack = jest.fn();
let mockInboxId: string | undefined = "inbox-1";
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack, replace: jest.fn() }), useLocalSearchParams: () => ({place_id:'guess',name:'Guessed cafe',inbox_id:mockInboxId,confidence:'medium',alternates:JSON.stringify([{google_place_id:'actual',name:'Actual cafe'}])}) }));
jest.mock('react-native', () => Object.create(jest.requireActual('react-native'), Object.getOwnPropertyDescriptors({View:'View',Pressable:'Pressable',StyleSheet:{create:(x:any)=>x},Alert:{alert:jest.fn()},FlatList:(p:any)=>require('react').createElement('List',null,p.data.map((item:any)=>require('react').createElement(require('react').Fragment,{key:item.google_place_id},p.renderItem({item}))))})));
jest.mock('react-native-safe-area-context',()=>({SafeAreaView:'SafeAreaView'}));
jest.mock('../../components/Text',()=>({Text:'Text'}));
jest.mock('../../components/Button',()=>({Button:'Button',Spacer:'Spacer'}));
jest.mock('../../components/FirstVisitCelebration',()=>({FirstVisitCelebration:'FirstVisitCelebration'}));
jest.mock('../../components/VisitCelebration',()=>({VisitCelebration:'VisitCelebration'}));
jest.mock('../../theme',()=>({colors:{},spacing:{},type:{}}));
jest.mock('../maps',()=>({}));
jest.mock('../visits',()=>({saveVisit:jest.fn(),recordPromptDecision:jest.fn(async()=>{}),rewardCopy:jest.fn()}));
jest.mock('../passive-confirm',()=>({getInboxReadResult:jest.fn(),removeFromInbox:jest.fn(async()=>{}),stopOf:jest.fn(async()=>({}))}));
jest.mock('../analytics',()=>({track:jest.fn(async()=>{})}));
let tree:any;
const eventNames=()=> (track as jest.Mock).mock.calls.map(c=>c[0]);
const press=async(title:string)=>{await act(async()=>tree.root.findAllByType('Button').find((b:any)=>b.props.title===title).props.onPress())};
const pick=async()=>{await act(async()=>tree.root.findByType('Pressable').props.onPress())};
beforeEach(async()=>{mockInboxId="inbox-1";jest.clearAllMocks();__resetUsernameGate();setUsernameGateAccount("A");(getInboxReadResult as jest.Mock).mockResolvedValue({status:"ready",entries:[{id:"inbox-1",place_id:"guess",detectedAt:1600000000000,alternates:[{google_place_id:"actual"}]}]});(saveVisit as jest.Mock).mockResolvedValue({id:'visit-1',restaurant_id:'restaurant-1',isFirstVisit:true});await act(async()=>{tree=create(<Screen/>)});});
afterEach(async()=>{await act(async()=>tree.unmount())});
test('opening correction picker is not a completed correction',async()=>{await press('Wrong restaurant');expect(eventNames()).not.toContain('confirm_corrected');expect(eventNames()).toContain('confirm_correction_started');expect(saveVisit).not.toHaveBeenCalled();});
test('dismissal is not counted as an inbox confirmation',async()=>{await press('Not here');expect(eventNames()).toContain('confirm_no');expect(eventNames()).not.toContain('inbox_confirmed');expect(eventNames()).toContain('inbox_dismissed');expect(removeFromInbox).toHaveBeenCalledWith('inbox-1');});
test('successful alternate save identifies the original and corrected venues',async()=>{await press('Wrong restaurant');await pick();expect(track).toHaveBeenCalledWith('confirm_corrected',expect.objectContaining({place_id:'guess',corrected_place_id:'actual',visit_id:'visit-1',inbox_id:'inbox-1',outcome_version:2}));expect(eventNames()).toContain('inbox_confirmed');});
test('failed alternate save never reports completed correction',async()=>{(saveVisit as jest.Mock).mockRejectedValueOnce(Error('offline'));await press('Wrong restaurant');await pick();expect(eventNames()).not.toContain('confirm_corrected');expect(eventNames()).not.toContain('inbox_confirmed');expect(removeFromInbox).not.toHaveBeenCalled();});
test('ordinary save still reports confirmed outcome',async()=>{await press('Yes, log visit');expect(eventNames()).toContain('confirm_yes');expect(eventNames()).toContain('inbox_confirmed');expect(eventNames()).not.toContain('confirm_corrected');});

test('rapid alternate taps save and record correction only once',async()=>{
 await press('Wrong restaurant');
 let resolveSave:any;
 (saveVisit as jest.Mock).mockImplementationOnce(()=>new Promise(resolve=>{resolveSave=resolve}));
 const onPress=tree.root.findByType('Pressable').props.onPress;
 let first:any,second:any;
 await act(async()=>{first=onPress();second=onPress()});
 expect(saveVisit).toHaveBeenCalledTimes(1);
 await act(async()=>{resolveSave({id:'visit-1',restaurant_id:'restaurant-1',isFirstVisit:true});await Promise.all([first,second])});
 expect((track as jest.Mock).mock.calls.filter(c=>c[0]==='confirm_corrected')).toHaveLength(1);
});

test('failed correction can be retried',async()=>{
 await press('Wrong restaurant');
 (saveVisit as jest.Mock).mockRejectedValueOnce(Error('offline'));
 await pick();await pick();
 expect(saveVisit).toHaveBeenCalledTimes(2);
 expect(eventNames().filter(x=>x==='confirm_corrected')).toHaveLength(1);
});

test('post-save feedback failure cannot create a second visit',async()=>{
 await press('Wrong restaurant');
 (recordPromptDecision as jest.Mock).mockRejectedValueOnce(Error('offline'));
 await pick();await pick();
 expect(saveVisit).toHaveBeenCalledTimes(1);
});

test('rapid Yes and contradictory actions cannot overlap a save',async()=>{
 let resolveSave:any;
 (saveVisit as jest.Mock).mockImplementationOnce(()=>new Promise(resolve=>{resolveSave=resolve}));
 const button=(title:string)=>tree.root.findAllByType('Button').find((b:any)=>b.props.title===title).props.onPress;
 const yes=button('Yes, log visit'),no=button('Not here'),wrong=button('Wrong restaurant'),skip=button("Don't ask again today for this place");
 let first:any;
 await act(async()=>{first=yes();void yes();await no();await wrong();await skip()});
 expect(saveVisit).toHaveBeenCalledTimes(1);
 expect(recordPromptDecision).not.toHaveBeenCalled();
 await act(async()=>{resolveSave({id:'visit-1',restaurant_id:'restaurant-1',isFirstVisit:true});await first});
 expect(recordPromptDecision).toHaveBeenCalledTimes(1);
 expect(recordPromptDecision).toHaveBeenCalledWith('guess','confirmed',expect.anything());
});

test('delayed confirmation keeps stored encounter time',async()=>{await press('Yes, log visit');expect(saveVisit).toHaveBeenCalledWith(expect.objectContaining({visitedAt:new Date(1600000000000)}));});
test('alternate confirmation keeps stored encounter time',async()=>{await press('Wrong restaurant');await pick();expect(saveVisit).toHaveBeenCalledWith(expect.objectContaining({googlePlaceId:'actual',visitedAt:new Date(1600000000000)}));});
test.each([{status:'unavailable'},{status:'ready',entries:[]},{status:'ready',entries:[{id:'inbox-1',place_id:'guess',detectedAt:Date.now()+86400000,alternates:[]}]}])('unavailable encounter never defaults to now: %j',async read=>{(getInboxReadResult as jest.Mock).mockResolvedValue(read);await press('Yes, log visit');expect(saveVisit).not.toHaveBeenCalled();});
test('stale screen cannot save another account encounter',async()=>{setUsernameGateAccount('B');setUsernameGateAccount('A');await press('Yes, log visit');expect(saveVisit).not.toHaveBeenCalled();});
test('account switch during inbox read cannot save',async()=>{
 let finish:any;(getInboxReadResult as jest.Mock).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
 const yes=tree.root.findAllByType('Button').find((b:any)=>b.props.title==='Yes, log visit').props.onPress;
 let pending:any;await act(async()=>{pending=yes()});setUsernameGateAccount('B');setUsernameGateAccount('A');
 await act(async()=>{finish({status:'ready',entries:[{id:'inbox-1',place_id:'guess',detectedAt:1600000000000,alternates:[]}]});await pending});
 expect(saveVisit).not.toHaveBeenCalled();
});
test('mismatched original venue cannot substitute another encounter',async()=>{(getInboxReadResult as jest.Mock).mockResolvedValue({status:'ready',entries:[{id:'inbox-1',place_id:'other',detectedAt:1600000000000,alternates:[]}]});await press('Yes, log visit');expect(saveVisit).not.toHaveBeenCalled();});

test('active foreground flow without inbox remains usable',async()=>{
 mockInboxId=undefined;await act(async()=>{tree.update(<Screen/>)});await press('Yes, log visit');
 expect(saveVisit).toHaveBeenCalledWith(expect.objectContaining({googlePlaceId:'guess',source:'auto'}));
 expect(getInboxReadResult).not.toHaveBeenCalled();
});
