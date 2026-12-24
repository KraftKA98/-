import os as _os, sys as _sys
if _os.environ.get('GIMMI_ALLOW_PROD') != '1':
    _sys.exit('CL2-FIX-04: тест открывает сайт с рабочим Supabase; запуск только явно: GIMMI_ALLOW_PROD=1')
"""Chat UX/failure regression. Only synthetic messages, mocked RPC/storage; never live private data.
Set GIMI_TEST_BROWSER=webkit for mobile WebKit, or GIMI_TEST_SITE for a published build.
Real recognition is covered separately by voice_local_v135_browser.py.
"""
import os,json,pathlib
from playwright.sync_api import sync_playwright
BASE=os.environ.get('GIMI_TEST_SITE','http://127.0.0.1:8273/')
ENGINE=os.environ.get('GIMI_TEST_BROWSER','chromium')
FIX=pathlib.Path('/workspace/gimi-audit-output/stt-fixture/test-ru.mp4')
A='00000000-0000-4000-a000-000000000001';C='00000000-0000-4000-a000-000000000010';M='00000000-0000-4000-a000-000000000101'
S='[data-transcript-local-v135="'+M+'"]';V='[data-voice-message-v55="'+M+'"]'
results=[]
with sync_playwright() as p:
 browser=getattr(p,ENGINE).launch(**({'executable_path':'/usr/bin/chromium','args':['--no-sandbox']} if ENGINE=='chromium' else {}),headless=True)
 context=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce',service_workers='block')
 page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def recording(route):
  data=FIX.read_bytes();value=route.request.headers.get('range','')
  headers={'Accept-Ranges':'bytes'}
  if value.startswith('bytes='):
   start,end=value[6:].split('-',1);start=int(start or 0);end=min(int(end) if end else len(data)-1,len(data)-1)
   headers['Content-Range']=f'bytes {start}-{end}/{len(data)}';route.fulfill(status=206,body=data[start:end+1],content_type='audio/mp4',headers=headers)
  else:route.fulfill(body=data,content_type='audio/mp4',headers=headers)
 page.route('**/stt/test-ru.mp4',recording)
 page.route('**/stt/client-v135.js?v=164',lambda r:r.fulfill(content_type='application/javascript',body='''
 export async function decodeVoice(){return new Float32Array(16000)}
 export class LocalSpeechClient {
  transcribe(s,progress){window.__recognitions=(window.__recognitions||0)+1;progress({phase:'model',fileLoaded:25,fileTotal:100});
   return new Promise((resolve,reject)=>{this.reject=reject;this.timer=setTimeout(()=>{progress({phase:'recognize'});this.timer=setTimeout(()=>resolve(window.__speechText),window.__speechDelay||150)},1500)})}
  stop(){clearTimeout(this.timer);this.reject?.(Object.assign(Error('cancelled'),{code:'cancelled'}))}
 }
 '''))
 page.goto(BASE,wait_until='load');page.wait_for_timeout(1200)
 page.evaluate(r'''async ([A,C,M])=>{
  setAccountV29({id:A,email:'fixture@example.invalid'});localStorage.setItem('gimi_local_speech_download_v135','1');
  window.__speechText='Контрольный текст расшифровки. '+('Проверяем доставку и условия покупки. '.repeat(22));window.__speechDelay=700;
  window.__rows=[{id:M,sender_id:A,body:'🎤 Голосовое сообщение',created_at:'2026-12-13T10:00:00Z',read_at:null}];
  window.__sent=new Map();window.__uploads=0;window.__sendCalls=0;window.__metaDenied=false;
  const query=table=>{const q={};for(const k of ['select','eq','order','limit','or','in'])q[k]=()=>q;q.then=resolve=>resolve({data:table==='hochu_direct_messages_v237'?window.__rows:[],error:null});return q};
  db={from:query,rpc:async(name,args)=>{
   if(name==='hochu_trade_v55'&&args.p_action==='voice_meta')return window.__metaDenied?{data:null,error:{code:'42501'}}:{data:args.p_data.ids.filter(id=>id===M).map(id=>({message_id:id,path:A+'/direct/'+C+'/fixture.m4a',mime:'audio/mp4',duration_ms:4700,size:42000})),error:null};
   if(name==='hochu_chat_tools_v37')return{data:{more:false},error:null};
   if(name==='hochu_comfort_v54'){
    if(args.p_action==='chat_meta')return{data:{replies:[],pins:[]},error:null};
    if(args.p_action==='send'){
     window.__sendCalls++;const d=args.p_data;let row=window.__sent.get(d.token);
     if(!row){row={id:crypto.randomUUID(),sender_id:A,body:d.body,created_at:new Date().toISOString()};window.__sent.set(d.token,row);window.__rows.push(row)}
     if(window.__failAfterCommit){window.__failAfterCommit=false;return{error:{message:'Ответ сервера потерян'},data:null}}return{data:{id:row.id},error:null};
    }
   }
   return{data:[],error:null};
  },storage:{from:()=>({download:async()=>({data:await(await fetch('./stt/test-ru.mp4')).blob(),error:null}),createSignedUrl:async()=>({data:{signedUrl:new URL('./stt/test-ru.mp4',location.href).href},error:null}),remove:async()=>({error:null})})},auth:{getSession:async()=>({data:{session:null}})}};
  uploadFileV54=async()=>{window.__uploads++;return{error:null}};
  modal({title:'Личный чат · проверка',body:'<div class="chat-scroll"><div class="chat" id="directMessagesV237" data-chat-id="'+C+'"></div></div>'+chatNewMarkupV37('direct',C)+'<form class="chat-composer" onsubmit="sendChatWithFileV30(event,\''+C+'\')">'+chatFilePickerV30()+'<textarea class="field" rows="1" name="body" aria-label="Сообщение" placeholder="Сообщение…"></textarea><button type="submit" class="btn" aria-label="Отправить">➤</button><button type="button" class="voice-start-v55" data-voice-start-v55 aria-label="Записать голосовое">🎤</button></form>'});
  document.getElementById('modal').classList.add('chat-modal');await loadChatHistoryV37('direct',C);
 }''',[A,C,M])
 page.locator(V+' [data-voice-act-v124=toggle]').wait_for()
 page.locator(S+' [data-transcript-act-v135=show]').click()
 page.wait_for_function('''s=>{const b=document.querySelector(s);return b&&(b.querySelector('[data-transcript-act-v135=agree]')||b.querySelector('progress[value="25"]')||b.querySelector('.voice-text-body-v123'))}''',arg=S)
 # Consent is read when the script initializes, before fixture localStorage is populated.
 if page.locator(S+' [data-transcript-act-v135=agree]').is_visible():page.locator(S+' [data-transcript-act-v135=agree]').click()
 try:page.locator(S+' progress[value="25"]').wait_for(timeout=7000)
 except Exception:
  print(json.dumps({'stage':'progress','text':page.locator(S).inner_text() if page.locator(S).count() else None,'errors':errors}),flush=True);raise
 assert 'текущий файл 25%' in page.locator(S).inner_text()
 page.locator(S+' .voice-text-body-v123').wait_for()
 body=page.locator(S+' .voice-text-body-v123');expand=page.locator(S+' [data-transcript-act-v135=expand]')
 assert expand.is_visible();height=body.bounding_box()['height'];expand.click();assert body.bounding_box()['height']>height
 expand.click();assert body.bounding_box()['height']<=height+1
 results.append('truthful file progress; long text expands and collapses')
 page.locator(V+' [data-voice-act-v124=toggle]').click()
 page.wait_for_function('''id=>{const a=document.querySelector('[data-voice-message-v55="'+id+'"] audio');return a&&!a.paused&&a.currentTime>0}''',arg=M)
 page.evaluate('''([C,M])=>{window.__originalAudio=document.querySelector('[data-voice-message-v55="'+M+'"] audio');window.__originalBubble=window.__originalAudio.closest('.bubble');window.__rows.push({id:crypto.randomUUID(),sender_id:'00000000-0000-4000-a000-000000000002',body:'Новое сообщение',created_at:new Date().toISOString()});return loadChatHistoryV37('direct',C)}''',[C,M])
 assert page.evaluate('''id=>document.querySelector('[data-voice-message-v55="'+id+'"] audio')===window.__originalAudio&&window.__originalAudio.isConnected&&!window.__originalAudio.paused&&window.__originalBubble.isConnected''',M)
 assert page.locator(S+' .voice-text-body-v123').count()==1
 page.locator(V+' [data-voice-act-v124=toggle]').click();assert page.locator(V+' audio').evaluate('e=>e.paused')
 slider=page.locator(V+' input[type=range]');slider.fill('2');slider.dispatch_event('input')
 page.wait_for_timeout(300)
 assert abs(page.locator(V+' audio').evaluate('e=>e.currentTime')-2)<.3, page.locator(V).evaluate('e=>({time:e.querySelector("audio").currentTime,duration:e.querySelector("audio").duration,slider:e.querySelector("input").value,disabled:e.querySelector("input").disabled,html:e.innerHTML.slice(-400)})')
 results.append('new messages keep the same connected audio, playback and transcript; pause and seek work')
 form=page.locator('.chat-composer');text=form.locator('textarea')
 assert form.locator('.voice-start-v55').count()==1
 form.locator('input[type=file]').set_input_files({'name':'test-note.txt','mimeType':'text/plain','buffer':b'fixture only'})
 page.wait_for_timeout(200)
 assert form.locator('.upload-item-v127').is_visible()
 assert form.locator('.upload-tray-v127').bounding_box()['y']<form.locator('.chat-input-row-v137').bounding_box()['y']
 if os.environ.get('GIMI_CHAT_SCREENSHOT'):
  page.evaluate('document.querySelector(".chat-scroll").scrollTop=0')
  page.screenshot(path=os.environ['GIMI_CHAT_SCREENSHOT'])
 form.locator('[data-upload-act-v127=remove]').click();assert not form.locator('.upload-item-v127').count()
 results.append('single attachment picker, compact preview above input, removal works')
 for width,height in [(320,844),(390,844),(430,844),(390,420)]:
  page.set_viewport_size({'width':width,'height':height});text.focus()
  page.wait_for_function('''()=>{const r=document.querySelector('.chat-input-row-v137').getBoundingClientRect();return r.bottom<=(visualViewport?.height||innerHeight)+(visualViewport?.offsetTop||0)+1}''',timeout=3000)
  v=page.evaluate('''()=>{const f=document.querySelector('.chat-input-row-v137'),r=f.getBoundingClientRect();return{fits:document.documentElement.scrollWidth<=innerWidth&&f.scrollWidth<=f.clientWidth,bottom:r.bottom,viewport:visualViewport?.height||innerHeight,top:visualViewport?.offsetTop||0}}''')
  assert v['fits'] and v['bottom']<=v['viewport']+v['top']+1,(width,height,v)
 page.set_viewport_size({'width':390,'height':844});text.evaluate('e=>e.style.fontSize="32px"');text.fill('Крупный шрифт и несколько строк сообщения')
 assert form.locator('.chat-input-row-v137').evaluate('e=>e.scrollWidth<=e.clientWidth')
 text.evaluate('e=>e.style.fontSize=""')
 results.append('320/390/430 widths, shortened keyboard viewport and 200% input font fit')
 # Lose the server response AFTER committing; retry must retain the same token.
 text.fill('Проверка повторной отправки');page.evaluate('window.__failAfterCommit=true')
 form.locator('button[type=submit]').click();form.locator('[data-chat-retry-v137]').wait_for()
 assert text.input_value()=='Проверка повторной отправки'
 form.locator('[data-chat-retry-v137]').click();page.wait_for_function('window.__sendCalls===2')
 assert page.evaluate('window.__sent.size')==1
 results.append('lost success response followed by retry creates one message using the same token')
 text.fill('Сообщение без сети');calls=page.evaluate('window.__sendCalls');context.set_offline(True)
 form.locator('button[type=submit]').click();assert text.input_value()=='Сообщение без сети'
 assert page.evaluate('window.__sendCalls')==calls
 assert form.locator('[data-chat-network-v137]').is_visible()
 context.set_offline(False);page.wait_for_timeout(150)
 assert page.evaluate('window.__sendCalls')==calls
 form.locator('[data-chat-retry-v137]').click();page.wait_for_function('n=>window.__sendCalls>n',arg=calls)
 results.append('offline text is retained; reconnect never auto-sends; explicit retry works')
 form.locator('input[type=file]').set_input_files({'name':'retry.txt','mimeType':'text/plain','buffer':b'file retry'})
 text.fill('Файл с повтором');page.evaluate('window.__failAfterCommit=true');form.locator('button[type=submit]').click()
 form.locator('[data-chat-retry-v137]').wait_for();form.locator('[data-chat-retry-v137]').click()
 page.wait_for_function('window.__sendCalls===5');assert page.evaluate('window.__uploads')==1
 results.append('file upload is reused on retry; no duplicate uploaded file')
 page.evaluate('''async C=>{window.__metaDenied=true;const s=getChatStateV37('direct',C);s.voiceAtV55=0;await loadVoiceMessagesV55(s)}''',C);page.wait_for_timeout(200)
 assert not page.locator(S+' .voice-text-body-v123').count()
 page.evaluate('setAccountV29(null)');page.wait_for_timeout(200)
 assert not page.locator('[data-transcript-local-v135]').count()
 assert page.evaluate('!Object.values(localStorage).some(v=>v.includes("Контрольный текст расшифровки"))')
 results.append('revoked access hides cached text; logout clears transcript DOM; transcript never in localStorage')
 assert not errors,errors
 print(json.dumps({'browser':ENGINE,'results':results,'errors':errors},ensure_ascii=False),flush=True)
 browser.close()
