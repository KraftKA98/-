// Run the worker with a mock browser. No subscriptions are created or messages sent.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const events={}, calls=[];
let tabs=[], notice;
const scope='https://example.org/-/';
const self={
  registration:{scope,showNotification:async(title,n)=>{notice=n}},
  clients:{matchAll:async()=>tabs,openWindow:async url=>calls.push(url)},
  addEventListener:(kind,fn)=>events[kind]=fn
};
vm.runInNewContext(readFileSync(new URL('../../sw.js',import.meta.url),'utf8'),{self,URL});
const uuid='10000000-0000-4000-8000-000000000001';
function trigger(kind,event){
  let task;
  events[kind]({...event,waitUntil:fn=>{task=fn}});
  return task;
}
await trigger('push',{data:{json:()=>({title:'Ответ',tag:uuid})}});
assert.equal(notice.data.notice,uuid);
await trigger('notificationclick',{notification:{...notice,close(){}}});
assert.deepEqual(calls,[scope+'?notice='+uuid]);
tabs=[{url:scope+'privacy.html',focus(){throw Error()}},
      {url:scope+'?theme=light',postMessage:m=>calls.push(m.id),focus:()=>calls.push('focus')}];
await trigger('notificationclick',{notification:{...notice,close(){}}});
assert.equal(calls.at(-2),uuid);
assert.equal(calls.at(-1),'focus');
tabs=[];
await trigger('notificationclick',{notification:{close(){},data:{notice:'https://untrusted.invalid/'}}});
assert.equal(calls.at(-1),scope);
console.log('PASS push UUID, new tab, existing app tab, invalid target');
