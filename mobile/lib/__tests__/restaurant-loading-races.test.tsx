import React from 'react';
import {Alert} from 'react-native';
import {addToWishlist} from '../palate-insights';
import Screen from '../../app/restaurant/[place_id]';
import {supabase} from '../supabase';
import {loadEditorialBlurb} from '../restaurant-blurb';
import {LoadError} from '../../components/LoadError';
const {create,act}=require('react-test-renderer');
let mockPlace='A',mockFocused=true;
jest.mock('expo-router',()=>({useRouter:()=>({back:jest.fn(),push:jest.fn()}),useLocalSearchParams:()=>({place_id:mockPlace}),useFocusEffect:(f:any)=>require('react').useEffect(()=>mockFocused?f():undefined,[f,mockFocused])}));
jest.mock('../supabase',()=>({supabase:{auth:{getUser:jest.fn()},from:jest.fn()}}));
jest.mock('../restaurant-blurb',()=>({loadEditorialBlurb:jest.fn()}));
jest.mock('../taste-vector',()=>({computeTasteVector:async()=>null}));
jest.mock('../personal-signal',()=>({loadPersonalSignal:async()=>null}));
jest.mock('../recommendation',()=>({assembleGraph:jest.fn(),getCompatibility:jest.fn()}));
jest.mock('../palate-insights',()=>({addToWishlist:jest.fn()}));
jest.mock('../visits',()=>({saveVisit:jest.fn()}));
jest.mock('../waitlist',()=>({isAdmin:async()=>false,blacklistPlace:jest.fn()}));
jest.mock('../haptics',()=>({triggerHapticSuccess:jest.fn()}));
jest.mock('../maps',()=>({openInAppleMaps:jest.fn(),openInGoogleMaps:jest.fn()}));
jest.mock('../recommendation-events',()=>({trackRecEvent:jest.fn(),recContextFor:jest.fn()}));
jest.mock('../menu-items',()=>({myRatingsForRestaurant:async()=>[],topItemsForRestaurant:async()=>[]}));
jest.mock('../place-photos',()=>({loadPlacePhotos:async()=>new Map()}));
jest.mock('../../components/Confetti',()=>({Confetti:()=>null}));
jest.mock('../../components/CuisinePicker',()=>({CuisinePicker:()=>null}));
jest.mock('../../components/PlaceArt',()=>({PlaceArt:()=>null}));
function deferred(){let resolve!:(v:any)=>void;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
const row=(name:string)=>({id:name,google_place_id:name,name,occasion_tags:[],flavor_tags:[]});
let tree:any;
const text=()=>JSON.stringify(tree.toJSON());
async function mount(){await act(async()=>{tree=create(<Screen/>);});}
async function route(id:string){mockPlace=id;await act(async()=>tree.update(<Screen/>));}
beforeEach(()=>{jest.clearAllMocks();mockPlace='A';mockFocused=true;(supabase.auth.getUser as jest.Mock).mockResolvedValue({data:{user:null},error:null});(loadEditorialBlurb as jest.Mock).mockResolvedValue(null);});
afterEach(async()=>{jest.useRealTimers();jest.restoreAllMocks();if(tree)await act(async()=>tree.unmount());tree=null;});
function replies(...results:any[]){const queue=[...results];(supabase.from as jest.Mock).mockImplementation(()=>{const q:any={select:()=>q,eq:()=>q,maybeSingle:()=>Promise.resolve(queue.shift())};return q;});}
test('database error is retryable, not a missing-place claim',async()=>{replies({data:null,error:new Error('offline')});await mount();expect(tree.root.findAllByType(LoadError)).toHaveLength(1);expect(text()).not.toContain("We don't have this place");});
test('new absent route cannot retain previous restaurant',async()=>{replies({data:row('A'),error:null},{data:null,error:null});await mount();await route('B');expect(text()).not.toContain('"A"');expect(text()).toContain("We don't have this place");});
test('older route response cannot overwrite a newer restaurant or start enrichment',async()=>{const old=deferred();replies(old.promise,{data:row('B'),error:null});await mount();await route('B');await act(async()=>old.resolve({data:row('A'),error:null}));expect(text()).toContain('"B"');expect(text()).not.toContain('"A"');expect(loadEditorialBlurb).toHaveBeenCalledTimes(1);});
test('late blurb belongs to its restaurant',async()=>{const old=deferred();replies({data:row('A'),error:null},{data:row('B'),error:null});(loadEditorialBlurb as jest.Mock).mockReturnValueOnce(old.promise).mockResolvedValueOnce('Current description');await mount();await route('B');await act(async()=>old.resolve('Wrong restaurant description'));expect(text()).toContain('Current description');expect(text()).not.toContain('Wrong restaurant description');});
test('blur before auth completes prevents restaurant and enrichment reads',async()=>{const auth=deferred();(supabase.auth.getUser as jest.Mock).mockReturnValue(auth.promise);replies({data:row('A'),error:null});await mount();mockFocused=false;await act(async()=>tree.update(<Screen/>));await act(async()=>auth.resolve({data:{user:null},error:null}));expect(supabase.from).not.toHaveBeenCalled();expect(loadEditorialBlurb).not.toHaveBeenCalled();});
test('auth failure does not silently display anonymous data',async()=>{(supabase.auth.getUser as jest.Mock).mockResolvedValue({data:{user:null},error:new Error('auth unavailable')});replies({data:row('A'),error:null});await mount();expect(tree.root.findAllByType(LoadError)).toHaveLength(1);expect(supabase.from).not.toHaveBeenCalled();});
test('repeated retry callback starts only one load',async()=>{const pending=deferred();replies({data:null,error:new Error('offline')},pending.promise);await mount();const retry=tree.root.findByType(LoadError).props.onRetry;await act(async()=>{retry();retry();});expect(supabase.from).toHaveBeenCalledTimes(2);await act(async()=>pending.resolve({data:row('Recovered'),error:null}));expect(text()).toContain('Recovered');});
test('old failed response cannot finish a newer pending route',async()=>{const old=deferred(),fresh=deferred();replies(old.promise,fresh.promise);await mount();await route('B');await act(async()=>old.resolve({data:null,error:new Error('stale failure')}));expect(tree.root.findAllByType(LoadError)).toHaveLength(0);expect(text()).not.toContain("We don't have this place");await act(async()=>fresh.resolve({data:row('B'),error:null}));expect(text()).toContain('"B"');});
test('unmount before restaurant response prevents enrichment',async()=>{const old=deferred();replies(old.promise);await mount();await act(async()=>tree.unmount());tree=null;await act(async()=>old.resolve({data:row('A'),error:null}));expect(loadEditorialBlurb).not.toHaveBeenCalled();});
test('retained retry from a different route cannot start an old-place request',async()=>{replies({data:null,error:new Error('offline')},{data:row('B'),error:null});await mount();const retry=tree.root.findByType(LoadError).props.onRetry;await route('B');await act(async()=>retry());expect(supabase.from).toHaveBeenCalledTimes(2);expect(text()).toContain('"B"');});

const nodeText=(n:any):string=>typeof n==='string'?n:(n.children??[]).map(nodeText).join('');
const savePress=()=>tree.root.findAll((n:any)=>typeof n.props.onPress==='function' && nodeText(n)==='Save')[0].props.onPress;
test('duplicate save taps issue only one wishlist write',async()=>{const pending=deferred();replies({data:row('A'),error:null});(addToWishlist as jest.Mock).mockReturnValue(pending.promise);await mount();const save=savePress();await act(async()=>{void save();void save();});expect(addToWishlist).toHaveBeenCalledTimes(1);});
test('old save completion cannot mark new restaurant saved',async()=>{const pending=deferred();replies({data:row('A'),error:null},{data:row('B'),error:null});(addToWishlist as jest.Mock).mockReturnValue(pending.promise);jest.useFakeTimers();const alert=jest.spyOn(Alert,'alert');await mount();await act(async()=>{void savePress()();});await route('B');await act(async()=>pending.resolve(undefined));await act(async()=>jest.runOnlyPendingTimers());expect(text()).not.toContain('"Saved"');expect(alert).not.toHaveBeenCalled();});
test('retained save handler from old route cannot initiate write',async()=>{replies({data:row('A'),error:null},{data:row('B'),error:null});await mount();const save=savePress();await route('B');await act(async()=>save());expect(addToWishlist).not.toHaveBeenCalled();});
test('save confirmation timer is suppressed after navigation',async()=>{replies({data:row('A'),error:null},{data:row('B'),error:null});(addToWishlist as jest.Mock).mockResolvedValue(undefined);jest.useFakeTimers();const alert=jest.spyOn(Alert,'alert');await mount();await act(async()=>savePress()());await route('B');await act(async()=>jest.runOnlyPendingTimers());expect(alert).not.toHaveBeenCalled();});
test('current save confirms normally once and disables further saves',async()=>{replies({data:row('A'),error:null});(addToWishlist as jest.Mock).mockResolvedValue(undefined);jest.useFakeTimers();const alert=jest.spyOn(Alert,'alert');await mount();const save=savePress();await act(async()=>save());await act(async()=>save());expect(text()).toContain('"Saved"');await act(async()=>jest.runOnlyPendingTimers());expect(alert).toHaveBeenCalledTimes(1);expect(addToWishlist).toHaveBeenCalledTimes(1);});
test('current failed save can be retried',async()=>{replies({data:row('A'),error:null});(addToWishlist as jest.Mock).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(undefined);jest.useFakeTimers();const alert=jest.spyOn(Alert,'alert');await mount();await act(async()=>savePress()());expect(alert).toHaveBeenCalledWith("Couldn't save",'offline');await act(async()=>savePress()());expect(addToWishlist).toHaveBeenCalledTimes(2);expect(text()).toContain('"Saved"');});
test('new restaurant can save while previous restaurant write is still pending',async()=>{const pending=deferred();replies({data:row('A'),error:null},{data:row('B'),error:null});(addToWishlist as jest.Mock).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(undefined);jest.useFakeTimers();jest.spyOn(Alert,'alert');await mount();await act(async()=>{void savePress()();});await route('B');await act(async()=>savePress()());expect(addToWishlist).toHaveBeenLastCalledWith('B',{source:'manual'});expect(text()).toContain('"Saved"');await act(async()=>pending.resolve(undefined));expect(text()).toContain('"Saved"');});
