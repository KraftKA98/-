import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
let now=Date.parse('2026-01-01T10:00:00Z'), calls=[], timers=new Map(), id=0, confirm=false, asks=[], banners={}, controls=[{hidden:true},{hidden:true}], listeners={};
let state={enabled:false};
class Clock extends Date { constructor(...args){super(...(args.length?args:[now]));} static now(){return now;} }
const events={addEventListener:(name,fn)=>{(listeners[name]??=[]).push(fn);}};
const document={...events,hidden:false,querySelectorAll:()=>controls,getElementById:name=>banners[name],
 createElement:()=>({setAttribute(){},remove(){delete banners[this.id];}}),body:{firstChild:null,insertBefore(el){banners[el.id]=el;}}};
const window={...events};
const gimmiCore={clock:d=>d.toISOString(),report:(...args)=>{throw Error(args.join(' '));},ask:async opts=>{asks.push(opts);return confirm;}};
let defer=null;
const db={rpc:async (name,args)=>{calls.push([name,args]);if(name.endsWith('_admin')) {state={enabled:args.p_enabled,until_at:args.p_until,overdue:false};}
 if(defer && name.endsWith('_status'))return await defer;
 return {data:{...state}};}};
vm.runInNewContext(fs.readFileSync(process.env.MAINTENANCE_SOURCE||'maintenance-v164.js','utf8'),{window,document,gimmiCore,db,Date:Clock,setTimeout:(fn,delay)=>{timers.set(++id,{at:now+delay,fn});return id;},clearTimeout:i=>timers.delete(i),user:{id:'tester'}});
const api=window.gimmiMaintenanceV164;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const dispatch=async(name,e={})=>{for(const fn of listeners[name]||[])fn(e);await flush();};
async function advance(ms){now+=ms;for(const [i,t] of [...timers])if(t.at<=now){timers.delete(i);await t.fn();}await flush();}
api.start(db.rpc('gimmi_maintenance_status'));await flush();assert.equal(calls.length,1);
for(let n=0;n<5;n++)await dispatch('focus');
assert.equal(calls.length,1);await advance(120000);assert.equal(calls.length,1);await advance(180000);assert.equal(calls.length,2);
assert.equal(api.isActive(),false);
let resolve; defer=new Promise(r=>resolve=r);
await dispatch('gimmi:data-error',{detail:{kind:'maintenance'}});
assert.equal(api.isActive(),true);assert.match(banners['gimmi-maintenance-banner'].textContent,/Идут работы/);assert(controls.every(el=>!el.hidden));assert.equal(calls.length,3);
state={enabled:true,until_at:new Date(now-1).toISOString(),overdue:true};resolve({data:state});defer=null;await flush();
assert(controls.every(el=>el.textContent.includes('срок истёк')));
const button={dataset:{on:'1'},closest:()=>({querySelector:()=>({value:'30'})}),isConnected:true,disabled:false};let reloads=0;
await api.adminAct(button,()=>{},()=>reloads++);assert.equal(asks.length,0);assert.equal(reloads,1);assert.equal(api.isActive(),false);
button.dataset.on='0';const before=calls.length;await api.adminAct(button,()=>{},()=>reloads++);
assert.equal(calls.length,before);assert.equal(button.disabled,false);assert.equal(asks[0].ok,'Остановить');assert.equal(asks[0].cancel,'Отмена');assert.match(asks[0].text,/Плановый срок:/);assert.equal(reloads,1);
confirm=true;await api.adminAct(button,()=>{},()=>reloads++);assert.equal(calls.length,before+1);assert.equal(api.isActive(),true);assert.equal(reloads,2);assert(controls.every(el=>!el.hidden));
console.log('ok: отложенный RPC, 2 минуты покоя, 5 фокусов, опрос через 5 минут, мгновенный отказ, CONTROL, отмена/подтверждение');
