// Isolated PostgreSQL (PGlite). Never connects to a live database.
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../..');
const migration = fs.readdirSync(path.join(root, 'supabase/migrations')).find(n => n.endsWith('_security_v133.sql'));
const q = x => "'" + String(x).replaceAll("'", "''") + "'";
const A='00000000-0000-4000-a000-000000000001', B='00000000-0000-4000-a000-000000000002';
const OLD='00000000-0000-4000-a000-000000000011', NEW='00000000-0000-4000-a000-000000000012', OTHER='00000000-0000-4000-a000-000000000013';
let passed=0;
(async()=>{
 const db = new PGlite();
 const sql = s => db.exec(s);
 async function as(role, s, uid=A) {
  await sql(`begin; set local role ${role}; select set_config('request.jwt.claims', ${q(JSON.stringify({sub:uid,role}))},true);`);
  try { const r=await sql(s); await sql('commit'); return r; } catch(e) { await sql('rollback'); throw e; }
 }
 async function ok(name, action) { await action(); passed++; console.log('ok '+name); }
 async function denied(name, action, pattern=/42501|permission denied|провер|подтверд|Подтверд|Сессия|устарел|Сначала|same|аккаунт/i) {
  let error; try { await action(); } catch(e) { error=e; }
  assert(error, name+' unexpectedly succeeded'); assert.match(error.message+' '+error.code, pattern); passed++; console.log('ok '+name);
 }
 await sql(`create role anon; create role authenticated; create role service_role;
 create schema auth; create schema storage; create schema hochu_deletion_private;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 create table auth.users(id uuid primary key);
 create table auth.sessions(id uuid primary key, user_id uuid references auth.users, created_at timestamptz, not_after timestamptz);
 insert into auth.users values('${A}'),('${B}');
 insert into auth.sessions values('${OLD}','${A}',now()-interval '1 day',null),('${OTHER}','${B}',now()-interval '1 day',null);
 create table public.profiles(id uuid primary key default gen_random_uuid(),avatar_path text);
 create table public.requests(id uuid primary key default gen_random_uuid(),image_paths text[] default '{}');
 create table public.offer_images(id uuid primary key default gen_random_uuid(),path text);
 create table public.hochu_crowd_campaigns_v200(id uuid primary key default gen_random_uuid(),image_paths text[] default '{}');
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,version text default 'v1',metadata jsonb default '{}',updated_at timestamptz default now(),last_accessed_at timestamptz);
 create table hochu_deletion_private.test_jobs(id uuid primary key default gen_random_uuid(),user_id uuid,token text);
 create function hochu_deletion_private.worker(text,jsonb) returns jsonb language plpgsql as $$ declare j uuid; begin
  insert into hochu_deletion_private.test_jobs(user_id,token) values(($2->>'user_id')::uuid,$2->>'token') returning id into j;
  return jsonb_build_object('id',j); end $$;
 grant usage on schema auth,storage to anon,authenticated,service_role;
 grant all on public.profiles,public.requests,public.offer_images,public.hochu_crowd_campaigns_v200,storage.objects to authenticated;
 `);
 await sql(fs.readFileSync(path.join(root,'supabase/migrations/20261212120000_gimi_image_check_v116.sql'),'utf8'));
 await sql(`insert into public.profiles(id,avatar_path) values('${A}','legacy-avatar.jpg');
 insert into public.requests(image_paths) values(array['legacy-wish.jpg']);
 insert into public.hochu_crowd_campaigns_v200(image_paths) values(array['legacy-crowd.jpg']);`);
 await sql(fs.readFileSync(path.join(root,'supabase/migrations',migration),'utf8'));
 await sql('update gimi_private.image_check_config_v116 set required=true');
 const mark=(bucket,name)=>as('service_role',`select public.gimi_image_checked_v116(${q(bucket)},${q(name)},2,2,90)`);
 const object=(bucket,name)=>as('authenticated',`insert into storage.objects(bucket_id,name) values(${q(bucket)},${q(name)})`);
 await ok('existing wish photos preserved',()=>as('authenticated',"update public.requests set image_paths=image_paths"));
 await ok('existing avatars preserved',()=>as('authenticated',"update public.profiles set avatar_path=avatar_path"));
 await ok('existing crowd photos preserved',()=>as('authenticated',"update public.hochu_crowd_campaigns_v200 set image_paths=image_paths"));
 await ok('publication without photograph allowed',()=>as('authenticated',"insert into public.requests default values"));
 for(const [bucket,attach] of [
  ['hochu-request-images',n=>`insert into public.requests(image_paths) values(array[${q(n)}])`],
  ['hochu-offer-images',n=>`insert into public.offer_images(path) values(${q(n)})`],
  ['hochu-crowd-images-v43',n=>`insert into public.hochu_crowd_campaigns_v200(image_paths) values(array[${q(n)}])`],
  ['hochu-avatars',n=>`update public.profiles set avatar_path=${q(n)} where id='${A}'`]
 ]) {
  const name=A+'/'+bucket+'.jpg'; await object(bucket,name);
  await denied(bucket+' unchecked binding rejected',()=>as('authenticated',attach(name)));
  await denied(bucket+' client cannot forge mark',()=>as('authenticated',`select public.gimi_image_checked_v116(${q(bucket)},${q(name)},2,2,90)`));
  await mark(bucket,name); await ok(bucket+' checked binding accepted',()=>as('authenticated',attach(name)));
  await denied(bucket+' attached object cannot be deleted',()=>as('authenticated',`delete from storage.objects where name=${q(name)}`));
  await denied(bucket+' attached object cannot be replaced',()=>as('authenticated',`update storage.objects set version='malicious-new-version' where name=${q(name)}`));
  await ok(bucket+' access timestamp update allowed',()=>as('authenticated',`update storage.objects set last_accessed_at=now() where name=${q(name)}`));
 }
 const loose=A+'/unbound.jpg'; await object('hochu-request-images',loose); await mark('hochu-request-images',loose);
 await as('authenticated',`update storage.objects set version='changed' where name=${q(loose)}`);
 await denied('replaced unbound file invalidates previous mark',()=>as('authenticated',`insert into public.requests(image_paths) values(array[${q(loose)}])`));
 const lease='00000000-0000-4000-a000-000000000111';
 await ok('server acquires image lease',async()=>assert.equal((await as('service_role',`select public.gimi_image_lock_v133('hochu-request-images',${q(loose)},'${lease}') as locked`))[0].rows[0].locked,true));
 await denied('client cannot remove file during validation',()=>as('authenticated',`delete from storage.objects where name=${q(loose)}`));
 await denied('client cannot recreate file during validation',()=>as('authenticated',`insert into storage.objects(bucket_id,name) values('hochu-request-images',${q(loose)})`));
 await ok('parallel sanitizer cannot steal active lease',async()=>assert.equal((await as('service_role',`select public.gimi_image_lock_v133('hochu-request-images',${q(loose)},gen_random_uuid()) as locked`))[0].rows[0].locked,false));
 await denied('wrong lease cannot mark a replacement',()=>as('service_role',`select public.gimi_image_mark_v133('hochu-request-images',${q(loose)},gen_random_uuid(),2,2,90)`));
 await ok('active lease can mark exact stored object version',()=>as('service_role',`select public.gimi_image_mark_v133('hochu-request-images',${q(loose)},'${lease}',2,2,90)`));
 await sql(`update gimi_private.image_locks_v133 set expires_at=clock_timestamp()-interval '1 second'`);
 await denied('expired sanitizer cannot mark a replacement',()=>as('service_role',`select public.gimi_image_mark_v133('hochu-request-images',${q(loose)},'${lease}',2,2,90)`));
 await as('service_role',`select public.gimi_image_lock_v133('hochu-request-images',${q(loose)},'${lease}',true)`);
 await ok('unbound file can be removed after validation',()=>as('authenticated',`delete from storage.objects where name=${q(loose)}`));
 const token='a'.repeat(64);
 const rpc=(role,action,data)=>as(role,`select public.gimi_delete_reauth_v133(${q(action)},${q(JSON.stringify(data))}::jsonb) as result`);
 const args={user_id:A,session_id:OLD,token};
 await denied('anonymous cannot create deletion proof',()=>rpc('anon','create',args));
 await denied('authenticated cannot forge deletion proof',()=>rpc('authenticated','create',args));
 const intent=(await rpc('service_role','create',args))[0].rows[0].result;
 const proof={...args,id:intent.id};
 await denied('old session cannot authorize deletion',()=>rpc('service_role','begin',proof));
 await denied('different user cannot authorize deletion',()=>rpc('service_role','begin',{...proof,user_id:B,session_id:OTHER}));
 await sql(`insert into auth.sessions values('${NEW}','${A}',clock_timestamp()+interval '1 second',null)`);
 await denied('wrong intent token rejected',()=>rpc('service_role','begin',{...proof,session_id:NEW,token:'b'.repeat(64)}));
 await ok('new login in same account accepted',async()=>assert.equal((await rpc('service_role','check',{...proof,session_id:NEW}))[0].rows[0].result.verified,true));
 assert.equal((await sql('select count(*)::int as n from hochu_deletion_private.test_jobs'))[0].rows[0].n,0);
 await ok('checking does not enqueue deletion',async()=>{});
 const begin=(await rpc('service_role','begin',{...proof,session_id:NEW}))[0].rows[0].result;
 await ok('fresh proof enqueues one deletion',async()=>assert.equal((await sql('select count(*)::int as n from hochu_deletion_private.test_jobs'))[0].rows[0].n,1));
 await ok('retry is idempotent',async()=>{const again=(await rpc('service_role','begin',{...proof,session_id:NEW}))[0].rows[0].result;assert.equal(again.id,begin.id);assert.equal((await sql('select count(*)::int as n from hochu_deletion_private.test_jobs'))[0].rows[0].n,1);});
 await denied('used proof cannot be checked again',()=>rpc('service_role','check',{...proof,session_id:NEW}));
 const second=(await rpc('service_role','create',{...args,token:'c'.repeat(64)}))[0].rows[0].result;
 await sql(`update hochu_deletion_private.reauth_v133 set expires_at=clock_timestamp()-interval '1 second' where id='${second.id}'`);
 await denied('expired proof rejected',()=>rpc('service_role','begin',{...args,id:second.id,session_id:NEW,token:'c'.repeat(64)}));
 const third=(await rpc('service_role','create',{...args,token:'d'.repeat(64)}))[0].rows[0].result;
 await sql(`update auth.sessions set not_after=clock_timestamp()-interval '1 second' where id='${NEW}'`);
 await denied('revoked or expired new session rejected',()=>rpc('service_role','begin',{...args,id:third.id,session_id:NEW,token:'d'.repeat(64)}));
 await denied('private intents not readable by client',()=>as('authenticated','select * from hochu_deletion_private.reauth_v133'));
 await db.close();console.log(`Passed ${passed} security database checks`);
})().catch(e=>{console.error(e);process.exitCode=1});
