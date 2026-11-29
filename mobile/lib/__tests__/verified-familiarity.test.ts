import AsyncStorage from '@react-native-async-storage/async-storage';
import { resolveVenue } from '../passive-pipeline';
import type { Restaurant } from '../places';
import type { RawVisit } from '../passive-capture';

const mockPlaces: Restaurant[] = [];
const mockHistory: Array<Record<string, unknown>> = [];
const mockQueries: Array<{table: string; filters: Array<[string,string,unknown]>}> = [];
jest.mock('../nearby-cache', () => ({getCachedNearby: jest.fn(async()=>mockPlaces),setCachedNearby:jest.fn()}));
jest.mock('../places',()=>({nearbyRestaurantsDetailed:jest.fn(()=>{throw Error('Paid lookup forbidden')}),nearbyRestaurants:jest.fn(()=>{throw Error('Paid lookup forbidden')})}));
jest.mock('../cuisine-catalogue',()=>({restaurantsNear:jest.fn(()=>{throw Error('Catalogue unnecessary with cache')})}));
jest.mock('../visits',()=>({refusalsNearStop:jest.fn(async()=>new Map()),DROP_AFTER_LOCAL_REFUSALS:2}));
jest.mock('../analytics',()=>({track:jest.fn()}));
jest.mock('../observability',()=>({breadcrumb:jest.fn(),captureError:jest.fn()}));
jest.mock('../supabase',()=>({supabase:{
  auth:{getUser:jest.fn(async()=>({data:{user:{id:'owner'}}}))},
  from:(table:string)=>{
    if(!['restaurants','visits'].includes(table))throw Error(`Unexpected table ${table}`);
    const query={table,filters:[] as Array<[string,string,unknown]>};mockQueries.push(query);
    const chain:any={
      select:()=>chain,
      eq:(column:string,value:unknown)=>{query.filters.push(['eq',column,value]);return chain},
      in:(column:string,values:unknown[])=>{query.filters.push(['in',column,values]);return chain},
      then:(resolve:any,reject:any)=>{
        const all=table==='restaurants'
          ? [...mockPlaces.map(p=>({id:`r-${p.google_place_id}`,google_place_id:p.google_place_id})),{id:'r-outside',google_place_id:'outside'}]
          : mockHistory;
        const data=all.filter((row:any)=>query.filters.every(([op,key,value])=>op==='eq'?row[key]===value:(value as unknown[]).includes(row[key])));
        return Promise.resolve({data,error:null}).then(resolve,reject);
      },
    };return chain;
  },
}}));
const HERE={lat:40.75,lng:-73.99};
const end=new Date(2026,8,21,13).getTime();
const raw:RawVisit={id:'synthetic',...HERE,horizontalAccuracy:10,arrivalAt:end-45*60000,departureAt:end,capturedAt:end,source:'stop',simulated:true};
function place(id:string,metres:number):Restaurant{return {google_place_id:id,name:id,primary_type:'restaurant',types:['restaurant'],latitude:HERE.lat+metres/6371000*180/Math.PI,longitude:HERE.lng} as Restaurant;}
function history(confirmed:boolean,source='auto',user='owner'){return {restaurant_id:'r-far',user_id:user,confirmed_by_user:confirmed,detection_source:source,...(source==='manual'?{import_source:'gmail'}:{})};}
beforeEach(async()=>{await AsyncStorage.clear();mockQueries.length=0;mockHistory.length=0;mockPlaces.splice(0,mockPlaces.length,place('near',0),place('far',25));});
async function first(){const result=await resolveVenue(raw);expect(result).not.toBeNull();return result!.candidates[0].google_place_id;}
it.each(['auto','manual'])('unconfirmed %s history cannot outweigh a closer candidate',async source=>{
  mockHistory.push(history(false,source));expect(await first()).toBe('near');
});
it.each(['auto','manual'])('confirmed %s history earns the existing familiarity benefit',async source=>{
  mockHistory.push(history(true,source));expect(await first()).toBe('far');
});
it('one verified visit is sufficient even beside unverified history',async()=>{
  mockHistory.push(history(false),history(true));expect(await first()).toBe('far');
});
it('another account history cannot earn a benefit',async()=>{
  mockHistory.push(history(true,'auto','other'));expect(await first()).toBe('near');
});
it('history reads remain bounded to current candidate IDs and current account',async()=>{
  mockHistory.push({restaurant_id:'r-outside',user_id:'owner',confirmed_by_user:true});await first();
  const visits=mockQueries.filter(q=>q.table==='visits');expect(visits.length).toBeGreaterThan(0);
  for(const query of visits){
    expect(query.filters).toContainEqual(['eq','user_id','owner']);
    expect(query.filters).toContainEqual(['eq','confirmed_by_user',true]);
    const ids=query.filters.find(([op,column])=>op==='in'&&column==='restaurant_id')?.[2] as string[];
    expect(ids.length).toBeGreaterThan(0);expect(ids.every(id=>['r-near','r-far'].includes(id))).toBe(true);
  }
});
// Existing imported false rows returned by saveVisit dedup are deliberately NOT
// upgraded here. Confirmation promotion remains a separate unresolved change.
