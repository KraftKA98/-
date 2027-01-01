import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {spawnSync} from 'node:child_process';
const workflow=fs.readFileSync('.github/workflows/backup-weekly-v156.yml','utf8');
assert.match(workflow,/^  issues: write$/m);
assert.match(workflow,/if: failure\(\) && !cancelled\(\)/);
assert.match(workflow,/if: success\(\)/);
assert.match(workflow,/cron: '23 1 \* \* \*'/);
const step=name=>{
 const lines=workflow.split('\n'), start=lines.findIndex(l=>l.trim()==='- name: '+name);
 assert(start>=0,name);
 const run=lines.findIndex((l,i)=>i>start&&l.trim()==='run: |');
 const out=[]; for(let i=run+1;i<lines.length&&(/^ {10}/.test(lines[i])||!lines[i]);i++) out.push(lines[i].slice(10));
 return out.join('\n');
};
const shell=(script,env)=>spawnSync('bash',['-e','-c',script],{env:{...process.env,...env},encoding:'utf8'});
let r=shell(step('Проверка секретов'),{DB:'',PASS:''});
assert.equal(r.status,1);assert.match(r.stdout,/SUPABASE_DB_URL BACKUP_PASSPHRASE/);
r=shell(step('Проверка секретов'),{DB:'not-a-real-connection',PASS:'too-short'});assert.equal(r.status,1);assert.match(r.stdout,/20 символов/);
r=shell(step('Проверка секретов'),{DB:'not-a-real-connection',PASS:'dummy-test-not-real-secret'});assert.equal(r.status,0);
// OPS-001: владелец видит, чего не хватает, где это взять и куда вставить; самые частые ошибки строки названы словами.
const secrets=env=>{const f=path.join(os.tmpdir(),'gimmi-secrets-'+process.pid);fs.writeFileSync(f,'');const r=shell(step('Проверка секретов'),{DB:'x',PASS:'dummy-test-not-real-secret',KEY:'k',SECRET:'s',...env,GITHUB_STEP_SUMMARY:f});const sum=fs.readFileSync(f,'utf8');fs.unlinkSync(f);return{...r,sum};};
r=secrets({DB:'',PASS:'',KEY:'',SECRET:''});assert.equal(r.status,1);
for(const n of ['SUPABASE_DB_URL','BACKUP_PASSPHRASE','SUPABASE_S3_KEY_ID','SUPABASE_S3_SECRET'])assert(r.sum.includes('**'+n+'** — '),n);
assert.match(r.sum,/Settings → Secrets and variables → Actions → New repository secret/);
for(const [DB,why] of [['postgresql://postgres.a:[YOUR-PASSWORD]@h:5432/postgres',/YOUR-PASSWORD/],['postgresql://postgres:hidden@db.abc.supabase.co:5432/postgres',/Session pooler/],['postgresql://postgres.a:hidden@h.pooler.supabase.com:6543/postgres',/6543/]]){
 r=secrets({DB});assert.equal(r.status,1);assert.match(r.stdout,why);assert(!(r.stdout+r.sum).includes('hidden'));
}
r=secrets({KEY:''});assert.equal(r.status,0);assert.match(r.stdout,/::warning::Не заданы: SUPABASE_S3_KEY_ID/);
r=secrets({});assert.equal(r.status,0);assert.equal(r.stdout+r.sum,'');
r=secrets({SECOND:'1',SECOND_BUCKET:'b'});assert.equal(r.status,0);assert.match(r.stdout,/BACKUP_SECOND_ENDPOINT BACKUP_SECOND_KEY_ID BACKUP_SECOND_SECRET/);
// OPS-005: второй склад по умолчанию выключен; отправляется только зашифрованное, суммы сверяются после скачивания обратно.
assert.match(workflow,/- name: Второй склад копий\n\s+if: \$\{\{ [^\n]*vars\.BACKUP_SECOND_ENABLED == '1' \}\}/);
{
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'gimmi-second-'));
 try{
  fs.mkdirSync(path.join(d,'store'));
  fs.writeFileSync(path.join(d,'rclone'),`#!/usr/bin/env node
const fs=require('fs'),path=require('path'),[,,cmd,from,to]=process.argv,at=p=>p.startsWith('second:')?path.join(process.env.STORE,p.slice(7)):p;
if(cmd!=='copyto')process.exit(2);
fs.mkdirSync(path.dirname(at(to)),{recursive:true});fs.copyFileSync(at(from),at(to));
if(process.env.DAMAGE&&to.startsWith('second:'))fs.appendFileSync(at(to),'!');
`,{mode:0o700});
  const sealed=path.join(d,'db.sql.gz.gpg'),plain=path.join(d,'db.sql');fs.writeFileSync(sealed,'sealed');fs.writeFileSync(plain,'secret');
  const send=(file,env={})=>spawnSync('bash',['scripts/backup-second-v164.sh',file],{env:{...process.env,PATH:d+':'+process.env.PATH,STORE:path.join(d,'store'),SECOND_ENDPOINT:'https://s3.example.test',SECOND_BUCKET:'gimmi-copy',SECOND_KEY:'k',SECOND_SECRET:'hidden',...env},encoding:'utf8'});
  let x=send(sealed);assert.equal(x.status,0,x.stderr);assert.match(x.stdout,/сверено файлов — 1/);assert(!x.stdout.includes('hidden'));
  x=send(sealed,{DAMAGE:'1'});assert.equal(x.status,1);assert.match(x.stdout,/другая сумма/);
  x=send(plain);assert.equal(x.status,1);assert.match(x.stdout,/Не зашифрованный/);
  x=send(sealed,{SECOND_SECRET:''});assert.equal(x.status,1);assert.match(x.stdout,/не задано: SECOND_SECRET/);
 }finally{fs.rmSync(d,{recursive:true,force:true});}
}
const storage=step('Копия файлов Storage, шифрование');
for(const [KEY,SECRET] of [['','dummy'],['dummy',''],['','']]){
 r=shell(storage,{KEY,SECRET,PASS:'dummy-test-not-real-secret'});assert.equal(r.status,1);assert.match(r.stdout,/файлы НЕ скопированы/);assert(!r.stdout.includes('dummy'));
}
assert.match(storage,/buckets=\$\(rclone lsf/);assert.match(storage,/rclone check .*--download/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'gimmi-backup-issues-'));
try{
 const state=path.join(dir,'state.json');
 fs.writeFileSync(state,JSON.stringify({open:[],actions:[]}));
 // Заглушка GitHub: закрытая локальная очередь задач. Никаких запросов к сервису.
 fs.writeFileSync(path.join(dir,'gh'),String.raw`#!/usr/bin/env node
const fs=require('fs'),p=process.env.MOCK_ISSUES,s=JSON.parse(fs.readFileSync(p)),a=process.argv.slice(2);
if(a[0]!=='issue')process.exit(2);
if(a[1]==='list'){console.log(JSON.stringify(s.open));process.exit(0);}
if(a[1]==='create')s.open.push({number:42,title:a[a.indexOf('-t')+1]});
if(a[1]==='close')s.open=s.open.filter(i=>i.number!==Number(a[2]));
s.actions.push(a[1]);fs.writeFileSync(p,JSON.stringify(s));
`,{mode:0o700});
 const env={PATH:dir+':'+process.env.PATH,MOCK_ISSUES:state,GITHUB_REPOSITORY:'example/test-only',GITHUB_SERVER_URL:'https://example.test',GITHUB_RUN_ID:'123'};
 const fake=action=>{const out=spawnSync('bash',['scripts/ci/backup-issues-v164.sh',action],{env:{...process.env,...env},encoding:'utf8'});assert.equal(out.status,0,out.stderr);return JSON.parse(fs.readFileSync(state));};
 let s=fake('fail');assert.equal(s.open.length,1);assert.deepEqual(s.actions,['create']);
 s=fake('fail');assert.equal(s.open.length,1);assert.deepEqual(s.actions,['create','comment']);
 s=fake('success');assert.equal(s.open.length,0);assert.deepEqual(s.actions,['create','comment','close']);
 s=fake('success');assert.deepEqual(s.actions,['create','comment','close']);
 // При провале выгрузки не записываем ложный успешный db/storage в журнал.
 const journal=step('Запись в журнал копий (CONTROL → Резервные копии)');
 fs.writeFileSync(path.join(dir,'psql'),'#!/bin/sh\necho "$*" >> "$MOCK_SQL"\ncat >> "$MOCK_SQL"\n',{mode:0o700});
 const log=path.join(dir,'sql.log');
 const jenv={...env,DB:'not-a-real-connection',DB_SHA:'a'.repeat(64),ST_SHA:'b'.repeat(64),DB_BYTES:'12',ST_BYTES:'34',RESTORE_OK:'false',MOCK_SQL:log};
 r=shell(journal,{...jenv,UPLOADED:'false'});assert.equal(r.status,0,r.stderr);
 const msg=fs.readFileSync(log,'utf8');assert(msg.includes('restore_check'));assert(!msg.includes("values ('db'"));assert(!msg.includes("values ('storage'"));
 fs.unlinkSync(log);
 r=shell(journal,{...jenv,UPLOADED:'true'});assert.equal(r.status,0,r.stderr);const ok=fs.readFileSync(log,'utf8');assert(ok.includes("values ('db'"));assert(ok.includes("values ('storage'"));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
const control=fs.readFileSync('control-v156.js','utf8');
const f=control.slice(control.indexOf('  function ops(d)'),control.indexOf('  /* CL2-SEC-01:',control.indexOf('  function ops(d)')));
const ops=vm.runInNewContext(f+';ops',{Date,E:x=>String(x),when:x=>x,num:x=>x});
const backup=h=>({made_at:new Date(Date.now()-h*3600000).toISOString(),bytes:1024});
const check={...backup(20),ok:true};
const fresh=ops({last_db:backup(35),last_storage:backup(35),last_restore_check:check});assert.match(fresh,/каждый день/);assert(!fresh.includes('role="alert"'));assert(!fresh.includes('воскресенье'));
const stale=ops({last_db:backup(37),last_storage:backup(35),last_restore_check:check});assert.equal(stale.match(/role="alert"/g).length,1);assert.match(stale,/копия старше 36 часов/);
// ADM-006: успешная, но давняя проверка восстановления выделяется так же, как просроченная копия, и виден её возраст.
const old=ops({last_db:backup(1),last_storage:backup(1),last_restore_check:{...backup(2880),ok:true}});assert.equal(old.match(/role="alert"/g).length,1);assert.match(old,/совпало с рабочей базой, 120 дн\. назад — проверки не было дольше 36 часов/);
const missing=ops({last_db:backup(1),last_storage:null,last_restore_check:{made_at:backup(1).made_at,ok:false}});assert.equal(missing.match(/role="alert"/g).length,2);assert.match(missing,/Файлы: копии нет/);assert.match(missing,/НЕ совпало/);
console.log('ok: секреты и частичная копия — красные, одна задача/комментарий/закрытие, неуспешная выгрузка не считается успешной, CONTROL отдельно показывает срок и файлы');
