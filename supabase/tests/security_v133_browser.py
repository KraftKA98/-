import os as _os, sys as _sys
if _os.environ.get('GIMMI_ALLOW_PROD') != '1':
    _sys.exit('CL2-FIX-04: тест открывает сайт с рабочим Supabase; запуск только явно: GIMMI_ALLOW_PROD=1')
import json,pathlib
from playwright.sync_api import sync_playwright
BASE='http://127.0.0.1:8273/'
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width in [320,390,1440]:
  c=b.new_context(viewport={'width':width,'height':844},reduced_motion='reduce')
  pg=c.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(BASE,wait_until='load');pg.wait_for_timeout(1500)
  assert pg.evaluate("document.documentElement.hasAttribute('data-gimi-top-v133')")
  assert pg.evaluate("getComputedStyle(document.documentElement).visibility")=='visible'
  for target in ['catalog','inbox','activity','profile','home']:
   pg.evaluate('(p)=>navigate(p)',target);pg.wait_for_timeout(150)
   assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
  assert not errors,errors
  results.append({'width':width,'topLevelVisible':True,'navigation':True,'pageErrors':errors});c.close()
 for sandbox in [None,'allow-scripts','']:
  c=b.new_context(viewport={'width':500,'height':900});pg=c.new_page();api=[]
  pg.on('request',lambda r:api.append(r.url) if '.supabase.co/rest/' in r.url else None)
  attr='' if sandbox is None else 'sandbox="'+sandbox+'"'
  pg.set_content('<iframe id="frame" '+attr+' src="'+BASE+'" width="390" height="844"></iframe>');pg.wait_for_timeout(900)
  frame=pg.locator('iframe').content_frame
  blank=pg.locator('iframe').element_handle().content_frame().url=='about:blank'
  hidden=blank or frame.locator('html').evaluate("e=>getComputedStyle(e).visibility==='hidden'")
  assert hidden,{'sandbox':sandbox,'url':pg.locator('iframe').element_handle().content_frame().url}
  assert not api,api
  results.append({'sandbox':sandbox,'applicationBlocked':hidden,'apiRequests':len(api)});c.close()
 b.close()
print(json.dumps(results,ensure_ascii=False))
