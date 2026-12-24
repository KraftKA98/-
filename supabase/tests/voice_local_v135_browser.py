import os as _os, sys as _sys
if _os.environ.get('GIMMI_ALLOW_PROD') != '1':
    _sys.exit('CL2-FIX-04: тест открывает сайт с рабочим Supabase; запуск только явно: GIMMI_ALLOW_PROD=1')
"""Uses synthetic/local fixtures, mocked chat access and the REAL speech model. Never reads a user's voice.
GIMI_STT_FIXTURES=/path/with/test-ru.mp4,.webm,.ogg python ...
GIMI_TEST_SITE can select the published site. A recording is fulfilled locally by Playwright.
"""
import os,json,pathlib
from playwright.sync_api import sync_playwright
BASE=os.environ.get('GIMI_TEST_SITE','http://127.0.0.1:8273/')
FIX=pathlib.Path(os.environ['GIMI_STT_FIXTURES'])
M='00000000-0000-4000-a000-000000000101'
N='00000000-0000-4000-a000-000000000102'
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844},reduced_motion='reduce');pg=c.new_page();errors=[];posts=[]
 c.grant_permissions(['clipboard-read','clipboard-write'])
 model_requests=[]
 c.on('request',lambda r:model_requests.append(r.url) if 'huggingface.co/' in r.url and '.onnx' in r.url else None)
 pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.on('request',lambda r:posts.append(r.url.split('?')[0]) if r.method not in ['GET','HEAD'] else None)
 pg.route('**/stt/test-ru.*',lambda route:route.fulfill(path=str(FIX/('test-ru.'+route.request.url.split('.')[-1])),content_type={'mp4':'audio/mp4','webm':'audio/webm','ogg':'audio/ogg'}[route.request.url.split('.')[-1]]))
 pg.goto(BASE,wait_until='load');pg.wait_for_timeout(1800)
 assert not any('/stt/' in r['name'] for r in pg.evaluate("performance.getEntriesByType('resource').map(r=>({name:r.name}))")),'Model loaded before consent'
 empty=pg.evaluate('''async()=>{
  const {LocalSpeechClient}=await import('./stt/client-v135.js?v=164');const client=new LocalSpeechClient();
  const silence=await client.transcribe(new Float32Array(32000),()=>{});
  let state=812;const noise=new Float32Array(32000);for(let i=0;i<noise.length;i++){state=(1664525*state+1013904223)>>>0;noise[i]=(state/2**32-.5)*.4;}
  const hiss=await client.transcribe(noise,()=>{});client.stop();return{silence,hiss};
 }''')
 assert empty=={'silence':'','hiss':''} and not model_requests,empty
 results.append('real worker rejects silence and stationary white noise before downloading the model')
 pg.evaluate('''async()=>{
  const A='00000000-0000-4000-a000-000000000001', C='00000000-0000-4000-a000-000000000010';
  setAccountV29({id:A,email:'fixture@example.invalid'});
  window.__downloads=0;window.__denied=false;window.__metaCalls=0;
  db={rpc:async(name,args)=>{
   if(name==='hochu_trade_v55'&&args.p_action==='voice_meta'){
    window.__metaCalls++;if(window.__denied)return{data:null,error:{code:'42501',message:'Unavailable'}};
    return{data:args.p_data.ids.map(id=>({message_id:id,path:A+'/direct/'+C+'/fixture.m4a',mime:'audio/mp4',duration_ms:4700,size:42000})),error:null};
   }
   return {data:[],error:null};
  },storage:{from:()=>({download:async(path,options,init)=>{window.__downloads++;window.__privateCachePolicy=init?.cache;return{data:await(await fetch('./stt/test-ru.mp4')).blob(),error:null}},createSignedUrl:async()=>({data:{signedUrl:new URL('./stt/test-ru.mp4',location.href).href},error:null})})},auth:{getSession:async()=>({data:{session:null}})}};
  localStorage.setItem('gimi_voice_v124:'+A,JSON.stringify({v:1,rate:1,items:{'00000000-0000-4000-a000-000000000101':{t:0,d:4.7,at:Date.now(),done:1,c:'direct:'+C}}}));
  modal({title:'Личный чат · тест',body:'<div id="directMessagesV237" class="chat" data-chat-id="'+C+'" data-workspace-private><div class="bubble" data-chat-message-v37="00000000-0000-4000-a000-000000000101">🎤 Голосовое сообщение<div data-voice-message-v55="00000000-0000-4000-a000-000000000101"></div></div><div class="bubble other" data-chat-message-v37="00000000-0000-4000-a000-000000000102">🎤 Голосовое сообщение<div data-voice-message-v55="00000000-0000-4000-a000-000000000102"></div></div></div>'});
  document.getElementById('modal').classList.add('chat-modal');
  const s=getChatStateV37('direct',C);s.rows=[{id:'00000000-0000-4000-a000-000000000101'},{id:'00000000-0000-4000-a000-000000000102'}];await loadVoiceMessagesV55(s);
 }''')
 box=pg.locator('[data-transcript-local-v135="'+M+'"]');box.wait_for()
 tools=pg.locator('[data-voice-message-v55="'+M+'"] .voice-tools-v124')
 assert tools.locator('[data-voice-act-v124=restart]').get_attribute('aria-label')=='Слушать сначала'
 assert not tools.locator('[data-voice-part-v124=hint]').is_visible()
 tools.locator('summary').click()
 assert 'только на этом устройстве' in tools.locator('[data-voice-part-v124=hint]').inner_text()
 tools.locator('summary').click()
 for rate in ['1,5×','2×','1×']:
  tools.locator('[data-voice-act-v124=speed]').click()
  assert tools.locator('[data-voice-act-v124=speed]').inner_text()==rate
 results.append('compact restart has an accessible label; device hint opens on tap; all three speeds work')
 box.locator('[data-transcript-act-v135=show]').click();pg.wait_for_timeout(150)
 assert '70 МБ' in box.inner_text();assert pg.evaluate('window.__downloads')==0
 results.append('first tap explains local processing and model download; no voice fetched yet')
 box.locator('[data-transcript-act-v135=agree]').click()
 box.locator('[data-transcript-act-v135=copy]').wait_for(timeout=240000)
 text=box.locator('.voice-text-body-v123').inner_text()
 assert 'доставк' in text.lower() and ('15' in text or 'пятнадцать' in text.lower()),text
 results.append({'actualRussianTranscript':text})
 assert pg.evaluate('window.__privateCachePolicy')=='no-store'
 box.locator('[data-transcript-act-v135=copy]').click()
 assert pg.evaluate('navigator.clipboard.readText()')==text
 results.append('copy button writes the complete recognized text to the clipboard')
 for width in [320,390,430,1440]:
  pg.set_viewport_size({'width':width,'height':844})
  assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert box.evaluate('e=>e.scrollWidth<=e.clientWidth'),width
  for outgoing in [True,False]:
   box.evaluate('(e,outgoing)=>e.closest(".bubble").classList.toggle("other",!outgoing)',outgoing)
   colors=box.locator('.voice-text-body-v123').evaluate('''e=>{
    const css=getComputedStyle(e),rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number);
    const lum=c=>rgb(c).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
    const a=lum(css.color),b=lum(css.backgroundColor);
    return{color:css.color,fill:css.webkitTextFillColor,contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
   }''')
   assert colors['contrast']>=4.5,(width,outgoing,colors)
   assert colors['fill']==colors['color'],colors
   for button in tools.locator('button,summary').all():
    if button.is_visible():
     rect=button.bounding_box();assert rect['width']>=44 and rect['height']>=44,rect
   height=tools.bounding_box()['height'];assert height<=96,(width,height)
   assert tools.evaluate('e=>e.scrollWidth<=e.clientWidth'),width
   results.append({'transcriptWidth':width,'outgoing':outgoing,'contrast':round(colors['contrast'],2),'toolbarHeight':height,'fits':True})
 box.evaluate('e=>e.closest(".bubble").classList.remove("other")')
 pg.set_viewport_size({'width':390,'height':844})
 tools.locator('[data-voice-act-v124=restart]').click()
 audio=pg.locator('[data-voice-message-v55="'+M+'"] audio')
 pg.wait_for_function('''id=>{const a=document.querySelector('[data-voice-message-v55="'+id+'"] audio');return a&&a.currentTime>0&&!a.paused}''',arg=M)
 audio.evaluate('a=>a.pause()')
 if os.environ.get('GIMI_STT_SCREENSHOT'):
  box.evaluate('e=>e.closest(".bubble").scrollIntoView({block:"center"})')
  pg.screenshot(path=os.environ['GIMI_STT_SCREENSHOT'])
 results.append('compact replay control still loads the recording and plays it from the start')
 downloads=pg.evaluate('window.__downloads');meta=pg.evaluate('window.__metaCalls')
 box.locator('[data-transcript-act-v135=hide]').click();box.locator('[data-transcript-act-v135=show]').click()
 box.locator('[data-transcript-act-v135=copy]').wait_for();assert pg.evaluate('window.__downloads')==downloads
 assert pg.evaluate('window.__metaCalls')>meta
 results.append('show again rechecks chat access and reuses text without downloading or recognition')
 second=pg.locator('[data-transcript-local-v135="'+N+'"]')
 second.locator('[data-transcript-act-v135=show]').click();second.locator('[data-transcript-act-v135=cancel]').click()
 second.locator('[data-transcript-act-v135=show]').wait_for();pg.wait_for_timeout(800)
 assert not second.locator('.voice-text-body-v123').count()
 results.append('cancel restores button and prevents late result')
 box.locator('[data-transcript-act-v135=hide]').click();pg.evaluate('window.__denied=true')
 box.locator('[data-transcript-act-v135=show]').click();pg.wait_for_timeout(150)
 assert not pg.locator('.voice-text-body-v123').count();assert pg.evaluate('window.__downloads')==downloads or pg.evaluate('window.__downloads')==downloads+1
 results.append('revoked chat access hides cached transcript')
 pg.evaluate('setAccountV29(null)');pg.wait_for_timeout(100)
 assert not pg.locator('[data-transcript-local-v135]').count();results.append('logout removes private transcript controls')
 assert not any('huggingface' in url or '/stt/' in url for url in posts),posts
 assert not errors,errors
 # Decode the formats used by Chrome/Firefox and Safari, without needing another inference.
 for ext in ['mp4','webm','ogg']:
  output=pg.evaluate('''async ext=>{
   const {decodeVoice}=await import('./stt/client-v135.js');const bytes=await(await fetch('./stt/test-ru.'+ext)).arrayBuffer();
   const samples=await decodeVoice(bytes);const n=samples.length;samples.fill(0);return n;
  }''',ext)
  assert 16000*3<output<16000*7,(ext,output)
  results.append({'decodedFormat':ext,'samples':output})
 cache=pg.evaluate('''async()=>{const out=[];for(const name of await caches.keys())for(const req of await(await caches.open(name)).keys())out.push(req.url);return out}''')
 assert sum('.onnx' in u for u in cache)>=2,cache
 assert not any('/storage/v1/' in u or 'test-ru' in u for u in cache),cache
 before=len(model_requests);pg.close()
 warm=c.new_page();warm.on('pageerror',lambda e:errors.append(str(e)))
 warm.route('**/stt/test-ru.mp4',lambda r:r.fulfill(path=str(FIX/'test-ru.mp4'),content_type='audio/mp4'))
 warm.goto(BASE,wait_until='load')
 quiet=warm.evaluate('''async()=>{
  const {decodeVoice,LocalSpeechClient}=await import('./stt/client-v135.js?v=164');
  const samples=await decodeVoice(await(await fetch('./stt/test-ru.mp4')).arrayBuffer());for(let i=0;i<samples.length;i++)samples[i]*=.015;
  const client=new LocalSpeechClient();const text=await client.transcribe(samples,()=>{});client.stop();return text;
 }''')
 assert 'доставк' in quiet.lower(),quiet
 assert len(model_requests)==before,(before,len(model_requests))
 results.append({'freshTabReusesModelWithoutOnnxNetworkDownload':True,'quietSpeechRecognized':quiet,'noPrivateAudioInCache':True})
 assert not errors,errors
 print(json.dumps({'results':results,'errors':errors},ensure_ascii=False),flush=True)
 b.close()
