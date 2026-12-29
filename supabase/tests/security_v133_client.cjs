// Focused UI tests in memory. No Supabase requests, files or accounts.
const {JSDOM}=require('jsdom');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const root=path.resolve(__dirname,'../..');
const A='00000000-0000-4000-a000-000000000001',B='00000000-0000-4000-a000-000000000002',OLD='00000000-0000-4000-a000-000000000011',NEW='00000000-0000-4000-a000-000000000012',INT='00000000-0000-4000-a000-000000000088';
const jwt=id=>'header.'+Buffer.from(JSON.stringify({session_id:id})).toString('base64url')+'.sig';
const tick=()=>new Promise(r=>setTimeout(r,15));let passed=0;
const check=(name,condition)=>{assert(condition,name);passed++;console.log('ok '+name)};
async function app(email=''){
 const dom=new JSDOM('<div id="modal"></div>',{url:'https://gimi.invalid/',runScripts:'outside-only'}),w=dom.window;
 let sid=OLD,signouts=0,ops=[];
 w.user={id:A,email};w.$=id=>w.document.getElementById(id);w.requireAuth=()=>!!w.user;w.toast=()=>{};
 w.modal=({title,body})=>{w.$('modal').innerHTML='<h2>'+title+'</h2>'+body};w.closeModal=()=>{w.$('modal').innerHTML=''};
 // 164.3.68 (п. 303): окно входа, как auth-v164.js, сообщает о себе хуком auth:opened.
 w.openAuth=()=>{w.modal({title:'Вход',body:'<form><button type="button" data-auth-tab-v77="login">Войти</button></form>'});const dialog=w.$('modal');w.gimmiCore.hooks.run('auth:opened',{form:dialog.querySelector('form'),dialog})};
 // ГИММИ 159 (AUDIT-023): модули подписываются на хуки gimmiCore; refreshAll зовёт подписчиков refresh:done, как на сайте.
 w.eval(fs.readFileSync(path.join(root,'core-helpers-v156.js'),'utf8'));
 w.refreshAll=async()=>{const result=true;await w.gimmiCore.hooks.runAsync('refresh:done',{result});return result};w.accountStampV29=()=>String(w.user?.id||'');w.setAccountV29=v=>{w.user=v};
 w.db={auth:{getSession:async()=>({data:{session:{access_token:jwt(sid)}}}),signOut:async()=>{signouts++;w.user=null;return {error:null}}}};
 w.eval(fs.readFileSync(path.join(root,'account-deletion-v31.js'),'utf8')); // аудит 119, п. 819: заявка и квитанция — общие для обоих способов
 w.openDeletionProgressV31=()=>w.modal({title:'Удаление выполняется',body:''});
 w.openAccountDeletionV31=()=>w.modal({title:'Удаление аккаунта',body:'<form data-password><input name="password"></form>'});
 w.deletionInvokeV31=async p=>{ops.push(p);if(p.op==='challenge')return{id:INT,token:'a'.repeat(64),expires_at:new Date(Date.now()+600000).toISOString()};if(p.op==='check_reauth')return{verified:true};return{accepted:true,id:INT,token:'b'.repeat(64)}};
 w.eval(fs.readFileSync(path.join(root,'deletion-reauth-v133.js'),'utf8'));
 return{w,ops,get signouts(){return signouts},sid:v=>{sid=v},close:()=>dom.window.close()};
}
(async()=>{
 let a=await app();let w=a.w;w.openAccountDeletionV31();
 check('phone-only account has reauthentication instead of password',!w.document.querySelector('[name=password]')&&!!w.document.querySelector('[data-delete-start-v133]'));
 w.document.querySelector('[data-delete-start-v133]').click();await tick();
 check('intent saved before local sign out',a.signouts===1&&!!w.sessionStorage.getItem('gimi_delete_intent_v133'));
 check('login shows cancellation and no auto-delete',!!w.document.querySelector('[data-delete-cancel-v133]')&&!a.ops.some(p=>p.op==='begin_reauthenticated'));
 w.user={id:B};a.sid(NEW);await w.refreshAll();check('different user cannot resume deletion',!a.ops.some(p=>p.op==='check_reauth'));
 w.user={id:A};a.sid(OLD);await w.refreshAll();check('refreshing old session is not reauthentication',!a.ops.some(p=>p.op==='check_reauth'));
 a.sid(NEW);await w.refreshAll();check('fresh login opens final confirmation',!!w.document.querySelector('[data-delete-final-v133]'));
 check('fresh login alone does not delete',!a.ops.some(p=>p.op==='begin_reauthenticated'));
 let form=w.document.querySelector('form');form.dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();check('blank final form cannot delete',!a.ops.some(p=>p.op==='begin_reauthenticated'));
 form.elements.confirmation.value='УДАЛИТЬ';form.elements.understood.checked=true;form.dispatchEvent(new w.Event('submit',{cancelable:true}));await tick();
 check('explicit confirmation sends exactly one request',a.ops.filter(p=>p.op==='begin_reauthenticated').length===1);
 check('receipt saved and intent cleared',!!w.localStorage.getItem('hochu_deletion_receipt_v31')&&!w.sessionStorage.getItem('gimi_delete_intent_v133'));a.close();
 a=await app('vk1@login.xn--c1akap.xn--p1ai');w=a.w;w.openAccountDeletionV31();check('external account does not demand nonexistent password',!w.document.querySelector('[name=password]'));a.close();
 a=await app('fixture@example.invalid');w=a.w;w.openAccountDeletionV31();check('email/password deletion retained',!!w.document.querySelector('[name=password]'));a.close();
 // Actual photo wrapper with controlled transfer and validation responses.
 const dom=new JSDOM('',{url:'https://gimi.invalid/',runScripts:'outside-only'});w=dom.window;
 w.user={id:A};w.requestPhotoCache=new Map();w.toast=()=>{};
 let transfers=0,checks=0,accept=false;
 w.uploadFileV54=async()=>{transfers++;return{data:{path:A+'/photo.jpg'},error:null}};
 w.db={functions:{invoke:async()=>{checks++;return accept?{data:{ok:true}}:{data:null,error:{context:{status:503,clone:()=>({json:async()=>({})})}}}}}};
 w.eval(fs.readFileSync(path.join(root,'photos-v70.js'),'utf8'));
 const file=new w.File(['fixture'],'photo.jpg',{type:'image/jpeg'});
 let r=await w.uploadFileV54('hochu-request-images',A+'/photo.jpg',file);
 check('unavailable validator fails closed',!!r.error&&transfers===1);
 accept=true;r=await w.uploadFileV54('hochu-request-images',A+'/photo.jpg',file);
 check('retry checks same transfer without duplicate upload',!r.error&&r.gimiVerifiedV133===true&&transfers===1&&checks===2);
 const before=checks;await w.uploadFileV54('hochu-chat-files-v30',A+'/file.pdf',file);check('ordinary chat attachments unchanged',checks===before);
 accept=false;r=await w.uploadFileV54('hochu-avatars',A+'/avatar.jpg',file);check('avatars also require successful validation',!!r.error);
 dom.window.close();console.log(`Passed ${passed} focused client checks`);
})().catch(e=>{console.error(e);process.exitCode=1});
