import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const py=spawnSync('python3',['-B','-c',String.raw`
import importlib.util, io,json
s=importlib.util.spec_from_file_location('health','scripts/ci/gimmi-health-v149.py'); h=importlib.util.module_from_spec(s);s.loader.exec_module(h)
class Reply(io.BytesIO):
 status=200
def examine(enabled, overdue, broken=False):
 calls=[]
 def opener(req,timeout):
  url=req if isinstance(req,str) else req.full_url
  calls.append(url)
  if url.endswith('config.js'): return Reply(b"supabaseKey: 'sb_publishable_fake'")
  if url.endswith('gimmi_maintenance_status'): return Reply(json.dumps(dict(enabled=enabled,overdue=overdue,changed_at='2026-01-01T10:00:00+00:00')).encode())
  if url.endswith('gimmi_heartbeat_v158'): return Reply(b'{"tick_age_min":31}')
  if url.endswith('storage/v1/status'): return Reply(b'{}')
  if 'requests?' in url: return Reply(b'[]')
  return Reply(b'broken' if broken else b'<div id="home"></div>')
 return lambda:h.check('https://mock.test/','https://db.test/',opener),calls
for overdue,name in [(False,'planned'),(True,'overdue')]:
 check,calls=examine(True,overdue)
 assert check()[0]==name and len(calls)==5 and not any('heartbeat' in u for u in calls)
for enabled,overdue,broken in [(False,False,False),(True,False,True)]:
 check,calls=examine(enabled,overdue,broken)
 try:check();raise AssertionError('ожидался отказ')
 except RuntimeError as err:assert str(err) in ('Dispatcher silent: 31 min','Missing home screen')
print('ok: работы подавляют только heartbeat; просрочка отдельна; чтение не скрывается')
`],{encoding:'utf8'});assert.equal(py.status,0,py.stderr);console.log(py.stdout.trim());
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pw-retry-'));
try{
 const attempt=path.join(tmp,'attempts'), sudoLog=path.join(tmp,'sudo-log'), orphan=path.join(tmp,'orphan');
 const install=path.resolve('scripts/ci/install-playwright-v164.sh');
 fs.mkdirSync(path.join(tmp,'node_modules/playwright'),{recursive:true});
 fs.writeFileSync(path.join(tmp,'node_modules/playwright/cli.js'),'// fake, never executed');
 // Fake sudo runs the requested timeout unprivileged; no packages or browsers are downloaded.
 fs.writeFileSync(path.join(tmp,'sudo'),`#!/bin/sh
 echo "$*" >> "$SUDO_LOG"
 [ "$1" = -n ] || exit 2
 shift
 exec "$@"
 `,{mode:0o700});
 fs.writeFileSync(path.join(tmp,'node'),`#!/bin/sh
 if [ "$1" = -e ]; then phase=verify
 elif [ "$2" = install-deps ]; then phase=deps
 elif [ "$2" = install ]; then phase=install
 else exit 2; fi
 printf '%s\\n' "$phase" >> "$ATTEMPTS"
 n=$(grep -c "^$phase$" "$ATTEMPTS")
 case "$SCENARIO:$phase:$n" in
 retry_deps:deps:1) (sleep 1; echo leaked > "$ORPHAN") & wait ;;
 retry_install:install:1) sleep 5 ;;
 fail_deps:deps:*) exit 7 ;;
 missing_browser:verify:*) exit 8 ;;
 retry_verify:verify:1) exit 8 ;;
 shared_budget:deps:1|shared_budget:install:1) sleep 0.6 ;;
 esac
 exit 0
 `,{mode:0o700});
 const env={...process.env,PATH:tmp+':'+process.env.PATH,ATTEMPTS:attempt,SUDO_LOG:sudoLog,ORPHAN:orphan,PW_INSTALL_TIMEOUT:'0.5s'};
 function scenario(name,expected,success,budget='0.5s'){
   fs.rmSync(attempt,{force:true});fs.rmSync(sudoLog,{force:true});
   const r=spawnSync('bash',[install,'chromium','webkit','firefox'],{env:{...env,SCENARIO:name,PW_INSTALL_TIMEOUT:budget},cwd:tmp,encoding:'utf8',timeout:15000});
   assert.equal(r.status,success?0:1,r.stderr||r.error);assert.deepEqual(fs.readFileSync(attempt,'utf8').trim().split('\n'),expected,r.stderr);
   // Timeout должен запускаться внутри sudo, иначе root apt-get переживает родителя.
   if(process.getuid?.()!==0) {
     const sudo=fs.readFileSync(sudoLog,'utf8').trim().split('\n');
     assert.equal(sudo.length,expected.filter(x=>x==='deps').length);
     assert(sudo.every(l=>l.startsWith('-n /usr/bin/timeout --signal=TERM --kill-after=10s ')&&l.includes(' install-deps chromium webkit firefox')));
   }
 }
 scenario('retry_deps',['deps','deps','install','verify'],true);
 scenario('fail_deps',['deps','deps'],false);
 scenario('retry_install',['deps','install','deps','install','verify'],true);
 scenario('missing_browser',['deps','install','verify','deps','install','verify'],false);
 scenario('retry_verify',['deps','install','verify','deps','install','verify'],true);
 // Both phases run less than the full per-attempt limit individually; their sum exceeds it.
 scenario('shared_budget',['deps','install','deps','install','verify'],true,'1s');
 assert(!fs.existsSync(orphan),'дочерний процесс первой попытки пережил timeout');
 assert.match(fs.readFileSync(install,'utf8'),/PW_INSTALL_TIMEOUT:-8m/);
 const workflow=fs.readFileSync('.github/workflows/ci-v151.yml','utf8');
 assert.match(workflow,/actions\/cache@[0-9a-f]{40}/);assert.match(workflow,/playwright.*1\.63\.0/);
 assert.match(workflow,/id: pw_install/);assert.match(workflow,/steps\.pw_install\.outcome == 'success'/);
 const jobs=Object.fromEntries([...workflow.matchAll(/^  ([a-z][a-z-]+):\s*\n([\s\S]*?)(?=^  [a-z][a-z-]+:\s*$|$(?![\s\S]))/gm)].map(([,name,body])=>[name,body]));
 for(const name of ['browser','smoke',...(jobs['supabase-official']?['supabase-official']:[])]){
   assert.match(jobs[name],/runs-on: ubuntu-24\.04/);assert.match(jobs[name],/ubuntu24\.04-1\.63\.0-/);
   assert.match(jobs[name],/install-playwright-v164\.sh/);
 }
 console.log('ok: общий предел, root timeout внутри sudo, одна повторная попытка, ложный успех без запуска браузера запрещён, suite не стартует после неуспешной установки');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}

/* OPS-003: наблюдатель на своём сервере — одно сообщение после двух неудач, одно при восстановлении, без повторов. */
const watch=spawnSync('python3',['-B','-c',String.raw`
import importlib.util
s=importlib.util.spec_from_file_location('w','deploy/watch/gimmi-watch.py'); w=importlib.util.module_from_spec(s); s.loader.exec_module(w)
def ok(): return 'normal',''
def bad(): raise TimeoutError('secret-address')
def late(): return 'overdue','2027-01-01'
state,log={},[]
for check in [ok,bad,ok,bad,bad,bad,ok,ok,late,late]:
 state,text=w.step(state,check,'сейчас'); log.append(text)
assert [bool(t) for t in log]==[False,False,False,False,True,False,True,False,False,True],log
assert 'TimeoutError' in log[4] and 'secret' not in log[4] and 'снова работает' in log[6] and 'работы не завершены' in log[9]
print('ok: наблюдатель пишет после двух неудач подряд, один раз, и сообщает о восстановлении')
`],{encoding:'utf8'});assert.equal(watch.status,0,watch.stderr);console.log(watch.stdout.trim());
