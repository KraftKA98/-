import os as _os, sys as _sys
if _os.environ.get('GIMMI_ALLOW_PROD') != '1':
    _sys.exit('CL2-FIX-04: тест открывает сайт с рабочим Supabase; запуск только явно: GIMMI_ALLOW_PROD=1')
"""Release 149. Uses the 10k-row local fixture, no writes outside Playwright."""
import json
from playwright.sync_api import sync_playwright
from release_v138_browser import BASE, ENGINE, actor, backend, pages, problems, uid
def test_backend(route):
    request=route.request
    if request.url.endswith('gimi_account_v149') and request.method=='POST':
        info=request.post_data_json
        resp={'watches':[],'later':[]}
        if info['p_action']=='watch':
            resp['watches']=[dict(id=uid(811),**info['p_data'])]
        if info['p_action']=='dashboard':
            resp=dict(total=2,mature=2,fast=1,mean=4,median=4,zero=1,completed=1,health=[],perf=[])
        route.fulfill(status=200,body=json.dumps(resp),headers={'Access-Control-Allow-Origin':'*'},content_type='application/json')
    else: backend(route)
with sync_playwright() as p:
    browser=getattr(p,ENGINE).launch(**({'executable_path':'/usr/bin/chromium','args':['--no-sandbox']} if ENGINE=='chromium' else {}))
    page=browser.new_page(is_mobile=True,has_touch=True,viewport={'width':390,'height':844},locale='ru-RU',reduced_motion='reduce',service_workers='block')
    page.set_default_timeout(5500)
    page.on('pageerror',lambda e: (problems.append(str(e)),print('JS error',e)))
    page.route('**/*.supabase.co/**',test_backend)
    page.goto(BASE,timeout=30000)
    page.wait_for_function('requestsReadyV138 && requests.length===40')
    page.wait_for_timeout(500)
    assert page.locator('.paths-v149 .home-path-v32').count()==4
    assert page.locator('.paths-v149 .action-seller').count()==1
    assert page.locator('#corpBannerV145').count()==0
    assert page.locator('#trustV142 dd').count()==3
    assert page.evaluate("""() => {
      const rect = s => document.querySelector(s).getBoundingClientRect();
      return rect('#trustV142').bottom <= rect('#heroV64 h1').top &&
        rect('.home-paths-v32 [data-corp-open-v145]').bottom < rect('.seller-entry-v35 button').top;
    }""")
    page.locator('.home-paths-v32 [data-corp-open-v145]').click()
    page.wait_for_function("document.querySelector('#modal [name=corp_on]')?.checked")
    page.evaluate('closeModal()')
    assert not page.locator('#kindness').count()
    assert page.evaluate('''()=>['айфон 18 про','iphone18pro','iphne18pro'].every(q=>requestSearchMatches({title:'iPhone 18pro'},q))''')
    assert page.evaluate(r"""()=>!urgentV149({description:'Срок покупки: Сегодня\nДата выбора срока: 2020-01-01'})&&urgentV149({description:'Срок покупки: Сегодня\nДата выбора срока: '+dayV149()})""")
    page.evaluate("navigate('catalog')")
    page.wait_for_timeout(400)
    for n in (80,120,160,200):
        page.evaluate("document.querySelector('#catalogRequests [data-page-more-v138]').scrollIntoView({block:'center',behavior:'instant'})")
        page.wait_for_function('n=>window149.items.length>=n',arg=n)
        page.wait_for_timeout(330)
        print('window',page.evaluate('[window149.items.length,window149.from,window149.unit,window149.columns,scrollY,document.documentElement.scrollHeight]'))
    assert pages[-1]['p_filter']['after']['id']==uid(pages[-1]['p_offset'])
    assert page.locator('#catalogRequests [data-wish-id]').count()<120
    page.evaluate("scrollTo({top:0,behavior:'instant'})")
    page.wait_for_timeout(430)
    assert page.locator('#catalogRequests [data-wish-id]').first.get_attribute('data-wish-id')==uid(1)
    page.evaluate("setCatalogKindV60('crowd')")
    page.wait_for_timeout(600)
    assert 'Сбросить поиск' not in page.locator('#catalog').inner_text()
    assert page.locator('#catalog').inner_text().count('Создать группу')==1
    page.evaluate("async id=>{setAccountV29({id});await refreshAll();setCatalogKindV60('wishes');renderCatalog()}",actor)
    page.wait_for_timeout(530)
    page.locator('#catalog .respond149 button').first.click()
    page.wait_for_timeout(450)
    page.locator('#modal form.quick149 input[name=price]').wait_for()
    page.locator("#modal form.quick149 [name=offer_availability]").wait_for()
    page.locator("#modal form.quick149 [name=offer_handover_days]").wait_for()
    page.locator('#modal form.quick149 input[name=price]').fill('1200')
    assert not page.locator('#modal .quick149 button[type=submit]').is_visible()
    page.locator('#modal button').filter(has_text='Проверить условия и продолжить').click()
    assert page.locator('#modal [name=price]').input_value().replace(' ','').replace('\xa0','')=='1200'
    assert page.locator('#modal button[type=submit]').is_visible()
    page.evaluate('closeModal();laterV149(requests[0].id)')
    page.locator('#modal button[type=submit]').click()
    page.wait_for_function("!$('overlay').classList.contains('show')")
    page.evaluate('watchV149()')
    page.locator('#modal [name=term]').fill('Телефон')
    page.locator('#modal form button').click()
    page.locator('#modal button').filter(has_text='Отменить').wait_for()
    page.evaluate('closeModal();matchingRequests=requests.slice(0,3);queueV149()')
    page.locator('#modal button').filter(has_text='Пропустить').click()
    assert '2 из 3' in page.locator('#modal').inner_text()
    page.evaluate('healthV149()')
    page.locator('.stats149').wait_for()
    page.evaluate(r"""()=>{const r=requests[0];r.buyer_id=user.id;r.created_at='2026-01-01';r.description='Срок покупки: Сегодня\nДата выбора срока: 2026-01-01';showRequest(r.id)}""")
    page.wait_for_timeout(480)
    page.locator('#modal .hint149 summary').click()
    page.locator('#modal button').filter(has_text='Изменить срок').click()
    page.locator('#modal [name=purchase_timing]').wait_for()
    page.evaluate("""()=>{closeModal();const r=requests[0];offers=[1,2].map((n)=>({id:'11000000-0000-4000-8000-00000000000'+n,request_id:r.id,created_at:r.created_at,price:30000+n,seller_id:requests[2].buyer_id,description:'Условия предложения:\\nПередача или выполнение в течение дней: '+n}));showRequest(r.id)}""")
    page.wait_for_timeout(400)
    page.locator('#requestOffers select[onchange*=priorities149]').select_option('time')
    page.locator('#requestOffers .choice149').first.wait_for()
    assert not problems,problems
    browser.close()
    print(ENGINE,'release 149 ok')
