import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
const C=createRequire(import.meta.url)('../../corp-v145.js');
let actor='owner',generation=1,sendCalls=[],clicks=0,resolveLoad,resolveSign;
const context=vm.createContext({
  window:{},corpCoreV145:C,get user(){return {id:actor};},
  accountStampV29:()=>generation,accountCurrentV29:s=>s===generation,
  db:{storage:{from:bucket=>({createSignedUrl:path=>new Promise(r=>{resolveSign=()=>r({data:{signedUrl:'https://example.test/temporary'},error:null});})})}},
  document:{createElement:()=>({click(){clicks++;},remove(){}}),body:{append(){}}},
  gimmiCore:{lazy:()=>new Promise(r=>{resolveLoad=()=>r({send:async (...args)=>{sendCalls.push(args);return {path:'owner/wish/file.pdf'};}});}),report(){}},
  toast(){},
});
vm.runInContext(readFileSync(new URL('../../corp-files-v164.js',import.meta.url),'utf8'),context);
const M=context.window.corpFilesV164;
const pdf={name:'file.pdf',type:'application/pdf',size:10};
assert.equal(await M.checkFile(pdf,['pdf']),'pdf');
await assert.rejects(()=>M.checkFile({...pdf,size:0},['pdf']),/до 10 МБ/);
await assert.rejects(()=>M.checkFile({name:'logo.svg',type:'image/svg+xml',size:20,text:async()=>'<svg><script>alert(1)</script></svg>'},['svg']),/скрипты/);
assert.equal(await M.checkFile({name:'logo.svg',type:'image/svg+xml',size:20,text:async()=>'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>'},['svg']),'svg');
let pending=M.upload(pdf,'pdf','wish','owner');resolveLoad();let sent=await pending;
assert.equal(sent.path,'owner/wish/file.pdf');assert.equal(sendCalls[0][0],'gimi-corp-files-v145');assert.equal(sendCalls[0][1],'owner/wish/');assert.equal(sendCalls[0][3].only,'pdf');
pending=M.upload(pdf,'pdf','wish','owner');actor='other';generation++;resolveLoad();await assert.rejects(()=>pending,/Аккаунт изменился/);assert.equal(sendCalls.length,1);
pending=M.download('owner/wish/file.pdf','file.pdf');generation++;resolveSign();await pending;assert.equal(clicks,0);
pending=M.download('owner/wish/file.pdf','file.pdf');resolveSign();await pending;assert.equal(clicks,1);
console.log('ok corp_files_lazy: validation, bucket/path, upload actor guard, signed URL account generation');
