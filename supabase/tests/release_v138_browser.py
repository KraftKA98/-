import os as _os, sys as _sys
if _os.environ.get('GIMMI_ALLOW_PROD') != '1':
    _sys.exit('CL2-FIX-04: тест открывает сайт с рабочим Supabase; запуск только явно: GIMMI_ALLOW_PROD=1')
"""Gimmi v138. Simulate 10,000 wishes and 60 notifications, never write to production.
Run with GIMI_TEST_SITE=http://127.0.0.1:8391/ and optionally GIMI_TEST_BROWSER=webkit.
"""
import os, json, datetime, hashlib
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright

BASE = os.environ.get('GIMI_TEST_SITE','http://127.0.0.1:8391/')
ENGINE = os.environ.get('GIMI_TEST_BROWSER','chromium')
def uid(i): return '11000000-0000-4000-8000-'+str(i).zfill(12)
def dt(i): return (datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(seconds=i)).isoformat()
actor, other = uid(20000), uid(30000)
def wish(i):
    return dict(id=uid(i),buyer_id=other,created_at=dt(i),status='open',is_hidden=False,
                title='Айфон 15' if i==9999 else 'Ноутбук '+str(i),city='Екатеринбург',budget=50000,
                category='Электроника',description='',image_paths=[],quantity=1,revision=1)
alerts=[dict(id=uid(i),title='Событие',recipient_id=actor,created_at=dt(i),read_at=None) for i in range(1,61)]
reads, pages, auctions, writes, problems, scripts, prefixes = [],[],[],[],[],[],[]
events=[]
def backend(route):
    request=route.request
    uri=urlsplit(request.url)
    path=uri.path.split('/')[-1]
    q=parse_qs(uri.query)
    method=request.method
    headers={'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Content-Range'}
    def reply(data,count=None):
        if count is not None: headers['Content-Range']='0-39/'+str(count)
        route.fulfill(status=200,body=json.dumps(data) if method!='HEAD' else '',headers=headers,content_type='application/json')
    if method=='OPTIONS':
        route.fulfill(status=204,headers={**headers,'Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'POST, GET, PATCH, HEAD, OPTIONS'})
        return
    events.append((path,method))
    if path=='gimi-password-range-v138':
        prefixes.append(request.post_data)
        route.fulfill(status=200,body=hashlib.sha1(b'password').hexdigest().upper()[5:]+':10\n',headers=headers)
        return
    if path=='profiles':
        reply(dict(id=actor,display_name='Тестовый покупатель'))
    elif path=='hochu_service_v30':
        info=request.post_data_json
        def ticket(i):return dict(id=uid(12000+i),number=i,status='in_progress',category='account',subject='Вопрос о профиле',updated_at=dt(i))
        if info['p_action']=='tickets':
            reply(dict(items=[ticket(i) for i in range(31,47)],staff=False))
        elif info['p_action']=='ticket_get':reply(dict(ticket=ticket(31),staff=False,replies=[],events=[]))
        else: reply([])
    elif path=='requests':
        if 'buyer_id' in q:
            reply([{**wish(50000),'buyer_id':actor,'status':'closed'}]);return
        if 'id' in q:
            reply(wish(9999) if 'eq.' in q['id'][0] else [])
            return
        reads.append(q)
        reply([wish(i) for i in range(1,41)],10000)
    elif path=='gimi_catalog_v138':
        args=request.post_data_json
        offset=args['p_offset']
        filters=args['p_filter']
        pages.append(args)
        terms=filters.get('terms',[])
        n=10000
        if 'iphone' in terms:
            rows=[wish(9999)]
            n=1
        elif terms or filters.get('smart') or filters.get('auction'):
            rows=[]; n=0
        else: rows=[wish(i) for i in range(offset+1,offset+41)]
        reply(dict(items=rows,total=n,auctions=[],activity=[],cells=[],
                   summary=dict(cities=1,budget=500000000,categories={'Электроника':9998,'Авто':2})))
    elif path=='hochu_auction_feed_v245':
        auctions.append(request.post_data_json['p_request_ids']);reply([])
    elif path=='notifications':
        if q.get('recipient_id')!=['eq.'+actor]: problems.append('unscoped notification operation')
        if method=='PATCH':
            writes.append(q)
            for item in alerts: item['read_at']=dt(0)
            reply([])
        elif method=='HEAD': reply([],sum(not n['read_at'] for n in alerts))
        elif 'id' in q: reply(alerts[0] if q['id'][0]=='eq.'+uid(1) else None)
        else: reply(alerts[50:] if 'or' in q else alerts[:51])
    elif path=='hochu_crowd_v43':reply([])
    elif path in ('signup','user','token'):problems.append('unexpected auth write');reply({})
    else:reply([])

def run_release_checks(p):
    browser=getattr(p,ENGINE).launch(**({'executable_path':'/usr/bin/chromium','args':['--no-sandbox']} if ENGINE=='chromium' else {}))
    context=browser.new_context(is_mobile=True,has_touch=True,viewport={'width':390,'height':844},locale='ru-RU',reduced_motion='reduce',service_workers='block')
    page=context.new_page()
    page.set_default_timeout(10000)
    page.on('pageerror',lambda e:problems.append(str(e)))
    page.on('request',lambda req:scripts.append(req.url) if req.resource_type=='script' else None)
    page.route('**/*.supabase.co/**',backend)
    page.goto(BASE,timeout=40000)
    page.wait_for_function('requestsReadyV138 && requests.length===40')
    page.wait_for_timeout(350)
    assert len(reads)==1 and reads[0]['limit']==['40'] and not pages, (len(reads),len(pages))
    assert not any(any(s in file for s in ['model-data.js','qrcode-generator','admin-tools','seller-tools.js']) for file in scripts)
    assert page.locator('#homeRequests [data-wish-id]').count()==20
    assert page.evaluate('totalWishesV138()')==10000
    page.evaluate("navigate('catalog')")
    page.wait_for_function("document.querySelectorAll('#catalogRequests [data-wish-id]').length===40")
    assert '10000' in page.locator('#catalogFilterSummary').inner_text().replace(' ','').replace('\xa0','')
    # Give the previous screen's two-frame scroll restoration time to complete.
    page.evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))")
    page.evaluate("document.querySelector('#catalogRequests [data-page-more-v138]').scrollIntoView({block:'center',behavior:'instant'})")
    page.wait_for_function("document.querySelectorAll('#catalogRequests [data-wish-id]').length===80")
    assert pages[-1]['p_offset']==40
    assert all(len(ids)<15 for ids in auctions)
    print(ENGINE,'20/40/80, initial reads',len(reads),'largest visible auction batch',max(map(len,auctions),default=0),flush=True)
    page.evaluate("window.scrollTo(0,0)")
    page.locator('#search').fill('айфон 15')
    page.wait_for_function("document.querySelector('#catalogRequests').innerText.includes('Айфон 15')")
    assert pages[-1]['p_filter']['terms']==['iphone','15']
    assert page.locator('#catalogRequests [data-wish-id]').count()==1
    page.locator('#search').fill('нет такого')
    page.locator('#catalogRequests').get_by_text('Совпадений нет',exact=False).first.wait_for()
    page.evaluate("clearCatalogSearchV57()")
    page.locator('[data-smart-v76="big"]').click()
    page.locator('#catalogRequests button:visible').filter(has_text='Сбросить').first.click()
    assert page.locator('[data-smart-v76="big"]').get_attribute('aria-pressed')=='false'
    assert page.locator('#catalogRequests [data-wish-id]').count()==40
    page.evaluate("setAuctionFeedFilter('catalog','only',true)")
    page.wait_for_function("document.querySelector('#catalogRequests').innerText.includes('Активных торгов')")
    page.evaluate("clearCatalogSearchV57()")
    assert page.evaluate("[['айфон','iPhone'],['iPhone','айфон'],['самсунг','Samsung'],['Samsung','Самсунг']].every(([q,t])=>requestSearchMatches({title:t},q))")
    print(ENGINE,'search beyond page one, empty, reset, auction filters',flush=True)
    page.evaluate("setCatalogKindV60('crowd');navigate('home');navigate('sellers')")
    page.locator('[data-s-cat-v100="Электроника"]').click()
    page.locator('[data-s-more-v100]').click()
    assert page.evaluate("catalogKindV60==='wishes' && catalogFilterV2321.category==='Электроника'")
    page.evaluate("navigate('activity')")
    for width in (320,390,430):
        page.set_viewport_size({'width':width,'height':844})
        if os.environ.get('GIMI_SHOTS'):page.screenshot(path=os.path.join(os.environ['GIMI_SHOTS'],f'{ENGINE}-{width}.png'))
        tabs=page.evaluate("""()=>[...document.querySelectorAll('#activity .activity-tabs-v34>.tab')].map(t=>[t.offsetTop,t.getBoundingClientRect().right,t.getBoundingClientRect().width,t.innerText])""")
        assert len(tabs)==5 and tabs[2][0]==tabs[0][0]<tabs[3][0]==tabs[4][0] and all(t[1]<=width+1 and t[2]>0 for t in tabs), tabs
    page.evaluate("navigate('crowd')")
    page.locator('.crowd-tabs-v138').wait_for()
    assert page.locator('#crowd button:visible').filter(has_text='Создать группу').count()==1
    assert 'нет открытых групп' in page.locator('#crowdList').inner_text()
    page.locator('.crowd-tabs-v138 button').last.click()
    assert 'Завершённых групп' in page.locator('#crowdList').inner_text(), page.locator("#crowdList").inner_text()
    page.evaluate("navigate('home')")
    page.locator('#wishInputV64').fill('Диван для балкона')
    page.locator('.bottom .want-dock-v66').click()
    page.locator('#modal [name=title]').wait_for()
    assert page.locator('#modal [name=title]').input_value()=='Диван для балкона'
    print(ENGINE,'mobile tabs, groups, draft',flush=True)
    page.evaluate("""async()=>{
      await Promise.all(['phone-model-data.js','car-model-data.js','qrcode-generator-1.4.4.js','seller-tools.js','admin-tools-v138.js'].map(lazyScriptV138));
      if (!Object.keys(modelsForBrand('Телефоны и аксессуары','Apple')).length ||
          !Object.keys(modelsForBrand('Авто','Toyota')).length || typeof qrcode!=='function'||typeof startOwnerPanelV138!=='function'||typeof openReplyTemplatesV138!=='function')throw Error('dynamic scripts')
    }""")
    page.evaluate("closeModal();openAuth()")
    page.evaluate("""async()=>{
      const f=document.querySelector('#modal form.auth-form-v65');
      f.elements.email.value='example@example.invalid'; f.elements.password.value='password';
      f.elements.consent.checked=f.elements.consent_terms.checked=true;
      await authSubmit({target:f,currentTarget:f,preventDefault(){},submitter:f.querySelector('[value=signup]')});
    }""")
    assert prefixes==['5BAA6'], prefixes
    page.evaluate("""async id=>{
      closeModal();setAccountV29({id});recoverySessionV29=accountStampV29();openNewPasswordV29();
      const f=document.querySelector('#modal form');
      f.elements.password.value=f.elements.confirm.value='password';
      await saveNewPasswordV29({currentTarget:f,preventDefault(){}});
    }""",actor)
    assert prefixes==['5BAA6','5BAA6'],prefixes
    print(ENGINE,'lazy scripts, leaked password blocked at registration and recovery',flush=True)
    page.evaluate("closeModal();openNotificationsV36()")
    page.wait_for_function("notifications.length===50 && $('unreadBadge').textContent==='60'")
    page.locator('#noticePanelV36 button').filter(has_text='Показать ещё').click()
    page.wait_for_function('notifications.length===60')
    page.evaluate('markAllRead()')
    page.wait_for_function("!notifications.some(n=>!n.read_at) && $('unreadBadge').textContent==='0'")
    assert len(writes)==1 and writes[0].get('read_at')==['is.null'] and 'id' not in writes[0]
    page.evaluate("closeModal();openSupportV30(false,30,'in_progress')")
    page.locator('#growthPanel .support-ticket').first.wait_for()
    page.evaluate("document.getElementById('modal').scrollTop=475")
    page.evaluate("document.querySelector('#growthPanel .support-ticket button').click()")
    page.locator('button[onclick*=backToSupportV138]').wait_for()
    page.evaluate("document.querySelector('button[onclick*=backToSupportV138]').click()")
    page.wait_for_function("document.querySelector('#growthPanel .support-ticket') && $('modal').scrollTop>400")
    assert page.evaluate("supportListV138.offset===30 && document.querySelector('#growthPanel select').value==='in_progress'")
    print(ENGINE,'support filter, page, scroll restored',flush=True)
    page.evaluate("closeModal();navigate('home')")
    events.clear()
    assert page.evaluate("refreshAll()"),(problems,events[-15:])
    assert page.evaluate("requests.some(r=>r.buyer_id===user.id&&r.status==='closed')")
    assert ('gimi_buyer_v58','POST') not in events
    page.evaluate("navigate('activity');setActivityV34('offers');setActivityV34('requests');setActivityV34('deals')")
    page.wait_for_timeout(400)
    assert events.count(('hochu_attention_calls_v53','POST'))==1,events
    assert events.count(('hochu_outcomes_v33','POST'))==1,events
    assert events.count(('notifications','HEAD'))<=2,events
    print(ENGINE,'signed-in refresh, personal history, no hidden quota reads or repeated activity requests',flush=True)
    # Dispatch the same UUID-only worker event that a tap sends. Mock destinations, not recipient checks.
    page.evaluate("""() => {
       window.pushed=[];
       goFromNotification=(id,notice)=>pushed.push(['chat',id,notice]);
       window.gimiAvailOpenV119=(request,id,notice)=>pushed.push(['offer',id,notice]);
       window.tap=id=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'gimi-notice',id}}));
       offers=[{request_id:requests[0].id,id:'11000000-0000-4000-8000-000000030000'}];
    }""")
    alerts[0].update(offer_id=other,request_id=other,title='Ответ продавца')
    page.evaluate('id=>tap(id)',uid(1))
    page.wait_for_function("pushed.length===1")
    alerts[0]['title']='Новое предложение'
    page.evaluate('id=>tap(id)',uid(1))
    page.wait_for_function("pushed.length===2")
    page.evaluate('id=>tap(id)',uid(9000))
    page.wait_for_timeout(250)
    assert page.evaluate('pushed')==[['chat',other,uid(1)],['offer',other,uid(1)]]
    print(ENGINE,'notification routing, inaccessible notification ignored',flush=True)
    page.evaluate("setAccountV29(null)")
    assert page.evaluate('notifications.length===0 && requests.length===0 && pagesV138.size===0')
    assert not problems,problems
    print(ENGINE,'60 unread, 50+10, mark all, no page errors',flush=True)
    context.close();browser.close()

if __name__=='__main__':
    with sync_playwright() as p:
        run_release_checks(p)
