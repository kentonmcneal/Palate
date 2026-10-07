const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {PGlite}=require(process.env.PGLITE_MODULE);
const root=path.resolve(__dirname,'../../..');
(async()=>{
 const db=new PGlite();let passed=0;
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;');
 for(const f of ['0033_cost_controls.sql','0179_budget_in_dollars_not_calls.sql','20261007133253_enforce_provider_spending_policies.sql',...fs.readdirSync(root+'/supabase/migrations').filter(f=>f.endsWith('_google_monthly_ceiling.sql'))]) await db.exec(fs.readFileSync(root+'/supabase/migrations/'+f,'utf8'));
 const day="(clock_timestamp() at time zone 'UTC')::date",month=`date_trunc('month',${day})::date`;
 const call=(price=20000,cap=5000000,date=day)=>db.query(`select * from public.bump_google_spend(${date},${price},${cap})`);
 const deny=async(fn,code='42501')=>{await assert.rejects(fn,e=>e.code===code);passed++;};
 async function operator(sql){await db.exec('reset role');await db.exec(sql);await db.exec('set role service_role');}
 await db.exec('set role service_role');
 await deny(()=>call());
 await operator(`update google_spend_policy set daily_cap_micros=5000000,monthly_cap_micros=100000`);
 await deny(()=>call()); // absent opening reconciliation
 await operator(`update google_spend_policy set opening_month=${month},opening_monthly_micros=10000`);
 await deny(()=>call(25000)); // optional rich requests independently blocked
 await deny(()=>call(19999), '22023');
 await deny(()=>call(20000,5000000,`${day}-1`),'22023');
 await deny(()=>call(20000,5000000,`${day}+1`),'22023');
 await deny(()=>call(20000,10000000));
 for(const price of [35000,35000,20000]){await call(price);passed++;}
 await deny(()=>call()); // exact monthly boundary including opening usage
 await db.exec('reset role');assert.equal((await db.query('select spend_micros from google_monthly_reservations')).rows[0].spend_micros,90000);passed++;
 await db.exec('set role service_role');
 await deny(()=>db.query('update google_spend_policy set monthly_cap_micros=999999'));
 await deny(()=>db.query('delete from google_monthly_reservations'));
 await deny(()=>db.query(`select * from reserve_google_spend_internal(${day},20000,5000000)`));
 for(const role of ['anon','authenticated']){await db.exec('reset role;set role '+role);await deny(()=>call());await deny(()=>db.query('select * from google_monthly_reservations'));}
 await operator(`update google_spend_policy set monthly_cap_micros=150000,allow_atmosphere=true`);
 await call(25000);passed++;
 await operator(`update google_spend_policy set monthly_cap_micros=100000`);await deny(()=>call());
 await operator(`update google_spend_policy set monthly_cap_micros=200000,opening_month=${month}-interval '1 month'`);await deny(()=>call());
 await operator(`update google_spend_policy set opening_month=${month},opening_monthly_micros=null`);await deny(()=>call());
 await operator(`update google_spend_policy set opening_monthly_micros=0,daily_cap_micros=20000;truncate google_usage_counter;truncate google_monthly_reservations;`);
 let r=await call(20000,20000);assert.equal(r.rows[0].new_spend_micros,20000);r=await call(20000,20000);assert(r.rows[0].new_spend_micros>20000);passed++; // helper must reject this over-daily total
 await db.exec('reset role');assert.equal((await db.query('select spend_micros from google_monthly_reservations')).rows[0].spend_micros,40000);passed++;
 await db.exec('begin;set local role service_role');await call(20000,20000);await db.exec('rollback');assert.equal((await db.query('select spend_micros from google_monthly_reservations')).rows[0].spend_micros,40000);passed++;
 await db.exec('delete from google_spend_policy;set role service_role');await deny(()=>call());
 await db.close();console.log(`PASS ${passed} monthly SQL/ACL assertions (in-memory PostgreSQL; not a multi-connection race test).`);
})().catch(e=>{console.error(e);process.exitCode=1});
