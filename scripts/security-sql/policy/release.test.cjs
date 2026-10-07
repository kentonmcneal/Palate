const fs=require('fs'),assert=require('assert/strict');
const {PGlite}=require(process.env.PGLITE_MODULE);
const path=require('path');
const root=path.resolve(__dirname,'../../..')+'/';
(async()=>{const db=new PGlite();
await db.exec('create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
for(const f of ['0033_cost_controls.sql','0179_budget_in_dollars_not_calls.sql'])await db.exec(fs.readFileSync(root+'supabase/migrations/'+f,'utf8'));
await db.exec('alter default privileges in schema public grant all on tables to anon,authenticated,service_role;alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;');
await db.exec(fs.readFileSync(root+'supabase/migrations/20261007133253_enforce_provider_spending_policies.sql','utf8'));
await db.exec('set role service_role');
await assert.rejects(()=>db.query("select * from bump_google_spend(current_date,35000,5000000)"),e=>e.code==='42501');
const x=await db.query("select reserve_llm_v1('00000000-0000-4000-8000-000000000001','proxy_blurb',repeat('a',64),'haiku45-text-20260929','claude-haiku-4-5-20251001',80) result");assert.equal(x.rows[0].result.admitted,false);
await db.exec('reset role');assert.equal((await db.query('select count(*)::int n from google_usage_counter')).rows[0].n,0);
for(const role of ['anon','authenticated']){await db.exec('set role '+role);await assert.rejects(()=>db.query("select reserve_llm_v1(null,null,null,null,null,null)"),e=>e.code==='42501');await db.exec('reset role');}
console.log('PASS exact combined release migration applies; service-role paid admissions denied; anonymous/authenticated RPC access denied; no Google counter writes.');await db.close();})().catch(e=>{console.error(e);process.exitCode=1;});
