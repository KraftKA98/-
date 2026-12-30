// Проверяет настоящий шаг workflow на локальном PostgreSQL, не обращаясь к рабочей базе или S3.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
const DB=process.env.STAND_DB||'gimi_ci';
assert.match(DB,/^[a-z][a-z0-9_]*$/);
assert(['127.0.0.1','localhost','::1'].includes(process.env.PGHOST||'127.0.0.1'));
for(const k of ['PGHOSTADDR','PGSERVICE','PGSERVICEFILE'])assert(!process.env[k],k);
const env={...process.env,PGHOST:process.env.PGHOST||'127.0.0.1'};
const query=sql=>{const r=spawnSync('psql',['-XAt','-v','ON_ERROR_STOP=1','-d',DB,'-c',sql],{env,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
assert.equal(query("select to_regprocedure('public.stand_select_offer(uuid,numeric,text)') is not null"),'t','Только синтетическая база');
const lines=fs.readFileSync('.github/workflows/backup-weekly-v156.yml','utf8').split('\n');
const first=lines.findIndex(l=>l.includes('Запись в журнал копий (CONTROL'));
const start=lines.findIndex((l,i)=>i>first&&l.trim()==='run: |');
assert(first>=0&&start>first);
const code=[];
for(let i=start+1;i<lines.length&&(!lines[i]||/^ {10}/.test(lines[i]));i++)code.push(lines[i].slice(10));
let testEnv={...env,DB,GITHUB_RUN_ID:'test-backup-fail',RESTORE_OK:'false',UPLOADED:'false',DB_SHA:'a'.repeat(64),ST_SHA:'b'.repeat(64),DB_BYTES:'12',ST_BYTES:'34',ST_COUNT:'0'};
const run=()=>{const r=spawnSync('bash',['-e','-c',code.join('\n')],{env:testEnv,encoding:'utf8'});assert.equal(r.status,0,r.stderr);};
try{
 run();assert.equal(query("select string_agg(kind||':'||ok,',' order by kind) from gimmi_ops_v151.backups where run_id='test-backup-fail'"),'restore_check:false');
 testEnv={...testEnv,GITHUB_RUN_ID:'test-backup-ok',RESTORE_OK:'true',UPLOADED:'true'};
 run(); assert.equal(query("select string_agg(kind||':'||ok,',' order by kind) from gimmi_ops_v151.backups where run_id='test-backup-ok'"),'db:true,restore_check:true,storage:true');
 console.log('ok: настоящий шаг записи журнала в PostgreSQL, частичная/неуспешная выгрузка не считается успешной копией');
}finally{query("delete from gimmi_ops_v151.backups where run_id in ('test-backup-fail','test-backup-ok')");}
