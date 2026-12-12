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
 pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.on('request',lambda r:posts.append(r.url.split('?')[0]) if r.method not in ['GET','HEAD'] else None)
 pg.route('**/stt/test-ru.*',lambda route:route.fulfill(path=str(FIX/('test-ru.'+route.request.url.split('.')[-1])),content_type={'mp4':'audio/mp4','webm':'audio/webm','ogg':'audio/ogg'}[route.request.url.split('.')[-1]]))
 pg.goto(BASE,wait_until='load');pg.wait_for_timeout(1800)
 assert not any('/stt/' in r['name'] for r in pg.evaluate("performance.getEntriesByType('resource').map(r=>({name:r.name}))")),'Model loaded before consent'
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
  },storage:{from:()=>({download:async()=>{window.__downloads++;return{data:await(await fetch('./stt/test-ru.mp4')).blob(),error:null}}})},auth:{getSession:async()=>({data:{session:null}})}};
  modal({title:'Личный чат · тест',body:'<div id="directMessagesV237" class="chat" data-chat-id="'+C+'" data-workspace-private><div class="bubble other" data-chat-message-v37="00000000-0000-4000-a000-000000000101"><div data-voice-message-v55="00000000-0000-4000-a000-000000000101"></div></div><div class="bubble other" data-chat-message-v37="00000000-0000-4000-a000-000000000102"><div data-voice-message-v55="00000000-0000-4000-a000-000000000102"></div></div></div>'});
  const s=getChatStateV37('direct',C);s.rows=[{id:'00000000-0000-4000-a000-000000000101'},{id:'00000000-0000-4000-a000-000000000102'}];await loadVoiceMessagesV55(s);
 }''')
 box=pg.locator('[data-transcript-local-v135="'+M+'"]');box.wait_for()
 box.locator('[data-transcript-act-v135=show]').click();pg.wait_for_timeout(150)
 assert '70 МБ' in box.inner_text();assert pg.evaluate('window.__downloads')==0
 results.append('first tap explains local processing and model download; no voice fetched yet')
 box.locator('[data-transcript-act-v135=agree]').click()
 box.locator('[data-transcript-act-v135=copy]').wait_for(timeout=240000)
 text=box.locator('.voice-text-body-v123').inner_text()
 assert 'доставк' in text.lower() and ('15' in text or 'пятнадцать' in text.lower()),text
 results.append({'actualRussianTranscript':text})
 for width in [320,390,1440]:
  pg.set_viewport_size({'width':width,'height':844})
  assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert box.evaluate('e=>e.scrollWidth<=e.clientWidth'),width
  results.append({'transcriptWidth':width,'fits':True})
 pg.set_viewport_size({'width':390,'height':844})
 if os.environ.get('GIMI_STT_SCREENSHOT'):pg.screenshot(path=os.environ['GIMI_STT_SCREENSHOT'])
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
 print(json.dumps({'results':results,'errors':errors},ensure_ascii=False),flush=True)
 b.close()
