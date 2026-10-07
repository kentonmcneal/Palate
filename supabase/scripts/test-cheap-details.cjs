const {setup,json}=require('./llm-admission/harness.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const place={id:'0',displayName:{text:'Neighborhood Restaurant'},types:['restaurant'],location:{latitude:40,longitude:-75},rating:4.5,userRatingCount:100,priceLevel:'PRICE_LEVEL_MODERATE',regularOpeningHours:{weekdayDescriptions:['Monday: 9 AM–5 PM']},businessStatus:'OPERATIONAL'};
 const rpc=()=>{throw Error('Routine details must never reserve AI');};
 const r=setup({rpc,syntheticGoogle:place,upsertBackend:async({body})=>json({...body,id:'saved-id',vibe:'cozy',review_snippets:['Previously retained text'],reviews_refreshed_at:'2026-10-01T00:00:00Z'})});
 const result=await r.details();assert.equal(result.status,200);assert.equal(r.state.google,1);assert.equal(r.state.paid,0);
 const opts=r.state.googleOptions[0];assert.equal(opts.sku,'details_enterprise');
 const fields=opts.init.headers['X-Goog-FieldMask'].split(',');
 for(const field of ['id','displayName','location','regularOpeningHours','rating','userRatingCount','priceLevel','businessStatus'])assert(fields.includes(field));
 for(const field of ['reviews','editorialSummary','servesWine','goodForGroups'])assert(!fields.includes(field));
 assert.equal(r.state.upserts[0].reviews_refreshed_at,null);assert.equal(result.body.place.vibe,'cozy');assert.equal(result.body.place.review_snippets[0],'Previously retained text');assert.equal(result.body.cache_write_confirmed,true);
 const failed=setup({rpc,syntheticGoogle:place,upsertBackend:async()=>json({message:'synthetic failure'},500)});const fallback=await failed.details();assert.equal(fallback.status,200);assert.equal(fallback.body.cache_write_confirmed,false);assert.equal(failed.state.google,1);assert.equal(failed.state.paid,0);
 const denied=setup({rpc,syntheticGoogle:place,googleDenied:true});const cached=await denied.details();assert.equal(cached.status,200);assert.equal(cached.body.degraded,true);assert.equal(denied.state.google??0,0);assert.equal(denied.state.paid,0);
 const empty=setup({rpc,syntheticGoogle:place,googleDenied:true,readBackend:async()=>[]});const unavailable=await empty.details();assert.equal(unavailable.status,503);assert.equal(unavailable.body.degraded,true);assert.equal(empty.state.paid,0);
 console.log('PASS actual details handler: cheaper SKU, essential fields, no AI, stored enrichment returned, persistence uncertainty, cached fallback and honest empty fallback. All transports synthetic.');
})().catch(e=>{console.error(e);process.exitCode=1});
