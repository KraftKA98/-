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
 const attempt=path.join(tmp,'attempts');
 fs.writeFileSync(path.join(tmp,'npx'),'#!/bin/sh\necho try >> "$ATTEMPTS"\n[ "$(wc -l < "$ATTEMPTS")" = 1 ] && sleep 10\n[ "$FAIL_BOTH" != 1 ]\n',{mode:0o700});
 const env={...process.env,PATH:tmp+':'+process.env.PATH,ATTEMPTS:attempt,PW_INSTALL_TIMEOUT:'0.1s'};
 let r=spawnSync('bash',['scripts/ci/install-playwright-v164.sh','chromium'],{env,encoding:'utf8',timeout:3000});assert.equal(r.status,0,r.stderr);assert.equal(fs.readFileSync(attempt,'utf8').trim().split('\n').length,2);
 fs.unlinkSync(attempt);r=spawnSync('bash',['scripts/ci/install-playwright-v164.sh','chromium'],{env:{...env,FAIL_BOTH:'1'},encoding:'utf8',timeout:3000});assert.notEqual(r.status,0);assert.equal(fs.readFileSync(attempt,'utf8').trim().split('\n').length,2);
 assert.match(fs.readFileSync('scripts/ci/install-playwright-v164.sh','utf8'),/PW_INSTALL_TIMEOUT:-8m/);
 const workflow=fs.readFileSync('.github/workflows/ci-v151.yml','utf8');assert.match(workflow,/actions\/cache@[0-9a-f]{40}/);assert.match(workflow,/playwright.*1\.63\.0/);
 console.log('ok: тайм-аут, ровно одна повторная попытка, повторный отказ');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
