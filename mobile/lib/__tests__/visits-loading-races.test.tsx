import React from 'react';
import {setUsernameGateAccount,__resetUsernameGate} from '../username-gate';
jest.mock('../supabase',()=>({supabase:{}}));
import Screen from '../../app/(tabs)/visits';
import {recentVisits} from '../visits';
import {getInbox} from '../passive-confirm';
import {LoadError} from '../../components/LoadError';
const {create,act}=require('react-test-renderer');
let mockFocused=true;
jest.mock('expo-router',()=>({useRouter:()=>({push:jest.fn()}),useFocusEffect:(f:any)=>require('react').useEffect(()=>mockFocused?f():undefined,[f,mockFocused])}));
jest.mock('../visits',()=>({recentVisits:jest.fn()}));
jest.mock('../passive-confirm',()=>({getInbox:jest.fn()}));
function deferred(){let resolve!:(v:any)=>void,reject!:(v:any)=>void;const promise=new Promise((r,j)=>{resolve=r;reject=j;});return{promise,resolve,reject};}
let tree:any;
async function mount(){await act(async()=>{tree=create(<Screen/>);});}
async function refocus(){mockFocused=false;await act(async()=>tree.update(<Screen/>));mockFocused=true;await act(async()=>tree.update(<Screen/>));}
const text=()=>JSON.stringify(tree.toJSON());
beforeEach(()=>{jest.clearAllMocks();__resetUsernameGate();setUsernameGateAccount("A");mockFocused=true;(recentVisits as jest.Mock).mockResolvedValue([]);(getInbox as jest.Mock).mockResolvedValue([]);});
afterEach(async()=>{if(tree)await act(async()=>tree.unmount());tree=null;});
test('old successful refresh cannot replace current pending-review count',async()=>{const old=deferred();(getInbox as jest.Mock).mockReturnValueOnce(old.promise).mockResolvedValueOnce([{},{}]);await mount();await refocus();await act(async()=>old.resolve([{}]));expect(text()).toContain('2 visits are waiting for you');expect(text()).not.toContain('1 visit is waiting for you');});
test('old failure cannot replace a successful refreshed empty history',async()=>{const old=deferred();(recentVisits as jest.Mock).mockReturnValueOnce(old.promise);await mount();await refocus();await act(async()=>old.reject(new Error('old network error')));expect(tree.root.findAllByType(LoadError)).toHaveLength(0);expect(text()).toContain('Nothing here yet');});
test('duplicate retries share one active history request',async()=>{const next=deferred();(recentVisits as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(next.promise);await mount();const retry=tree.root.findByType(LoadError).props.onRetry;await act(async()=>{retry();retry();});expect(recentVisits).toHaveBeenCalledTimes(2);await act(async()=>next.resolve([]));expect(tree.root.findAllByType(LoadError)).toHaveLength(0);});

test.each(['B',null,'A-B-A'])('account transition %s invalidates pending history before rerender',async next=>{const old=deferred();(getInbox as jest.Mock).mockReturnValueOnce(old.promise);await mount();setUsernameGateAccount(next==='A-B-A'?'B':next);if(next==='A-B-A')setUsernameGateAccount('A');await act(async()=>old.resolve([{}]));expect(text()).not.toContain('1 visit is waiting for you');});
test('account rerender clears old pending counts and loads new account',async()=>{(getInbox as jest.Mock).mockResolvedValueOnce([{}]).mockResolvedValueOnce([{},{}]);await mount();setUsernameGateAccount('B');await act(async()=>tree.update(<Screen/>));expect(text()).toContain('2 visits are waiting for you');expect(text()).not.toContain('1 visit is waiting for you');expect(recentVisits).toHaveBeenCalledTimes(2);});
test('signed-out history does not dispatch private reads',async()=>{setUsernameGateAccount(null);await mount();expect(recentVisits).not.toHaveBeenCalled();expect(getInbox).not.toHaveBeenCalled();});
