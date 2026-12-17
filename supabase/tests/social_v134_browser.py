import os as _os, sys as _sys
if _os.environ.get('GIMMI_ALLOW_PROD') != '1':
    _sys.exit('CL2-FIX-04: тест открывает сайт с рабочим Supabase; запуск только явно: GIMMI_ALLOW_PROD=1')
import os,json,re
from playwright.sync_api import sync_playwright
BASE=os.environ.get('GIMI_TEST_SITE','http://127.0.0.1:8273/')
results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 for width in [320,390,1440]:
  c=b.new_context(viewport={'width':width,'height':844},reduced_motion='reduce');pg=c.new_page();errors=[];external=[]
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.on('request',lambda r:external.append(r.url) if re.search(r'telegram|t\.me/',r.url,re.I) else None)
  pg.goto(BASE,wait_until='load');pg.wait_for_timeout(1200)
  pg.evaluate("()=>{window.HOCHU_CONFIG.telegramBotId='obsolete-client-setting';openAuth()}");pg.wait_for_timeout(200)
  assert not pg.locator('[data-social-v73="telegram"]').count()
  assert not re.search('telegram|телеграм',pg.locator('#modal').inner_text(),re.I)
  assert pg.locator('#modal [name=email]').count()>0
  pg.evaluate("()=>{closeModal();window.HOCHU_CONFIG.vkAppId='fixture-id';openAuth()}");pg.wait_for_timeout(150)
  buttons=pg.locator('#modal [data-social-v73]')
  assert buttons.count()==1 and buttons.first.get_attribute('data-social-v73')=='vk'
  assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
  pg.evaluate("()=>{closeModal();navigate('catalog')}");pg.wait_for_timeout(150)
  assert pg.locator('#catalog.active').count()==1
  assert not errors,errors
  assert not external,external
  results.append({'width':width,'emailPresent':True,'removedLoginAbsent':True,'vkOnlyWhenConfigured':True,'catalogWorks':True,'errors':errors,'removedProviderRequests':len(external)})
  c.close()
 b.close()
print(json.dumps(results,ensure_ascii=False))
