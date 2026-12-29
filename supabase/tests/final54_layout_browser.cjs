// Geometry regression with synthetic content: same source CSS and lazy module styles as the website.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), assert = require('node:assert/strict');
const pw = require('playwright');
const root = path.resolve(__dirname, '../..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');
const css = ['tokens-v156.css','base-v164.css','sections-v164.css','ui-kit-v159.css','look-v164.css','features-v164.css','screens-v159.css','late-v164.css'].map(n => {
  const t = read(n); return /^\s*(?:\/\*(?:[^*]|\*(?!\/))*\*\/\s*)*@layer\s/.test(t) ? t : '@layer legacy{' + t + '}';
}).join('\n');
const styles = [];
const style = (_, text, layer = 'legacy') => styles.push('@layer ' + layer + '{' + text + '}');
vm.runInNewContext(read('catalog-wide-v164.js'), { gimmiCore: { style } });
for (const [file, start, end, env] of [
  ['capsule-v164.js', "gimmiCore.style('capsule-v164'", "', 'screens');", { gimmiCore:{style}, MINI:64 }],
  ['offer-rows-v164.js', "C.style('offer-rows-v164'", "`, 'screens');", { C:{style} }],
]) {
  const s = read(file), a = s.indexOf(start), b = s.indexOf(end,a) + end.length;
  vm.runInNewContext(s.slice(a,b), env);
}
const ctrl = read('control-v156.js'), start = ctrl.indexOf('const css = `');
const c = ctrl.slice(start,ctrl.indexOf('`;\n  gimmiCore.style',start)+2);
vm.runInNewContext(c + ';style("control",css);', {style});
const a164 = ctrl.indexOf("gimmiCore.style(\n    'c164css'"), b164 = ctrl.indexOf('\n  );',a164)+5;
vm.runInNewContext(ctrl.slice(a164,b164), {gimmiCore:{style}});
const pageHtml = (body, extra = '') => '<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>@layer reset,tokens,legacy,components,screens;' + css + styles.join('\n') + extra + '</style></head><body>' + body + '</body></html>';
const cap = label => '<div class="g-cap" style="height:64px"><div class="g-cap-mini"><svg class="g-cap-mark"></svg><button class="g-cap-tx"><b>' + label + '</b><span>Встреча сегодня</span></button><button class="g-cap-go">Ответить</button></div></div>';
(async()=>{
 const browser=await pw.chromium.launch();
 const page=await browser.newPage({reducedMotion:'reduce'}), failures=[];
 const check=(name, ok, detail)=>{console.log(ok?'ok':'FAIL',name,JSON.stringify(detail));if(!ok) failures.push(name)};
 try{
  for(const width of [320,390,768,900,1024,1180,1279,1280,1920]){
   await page.setViewportSize({width,height:844});
   await page.setContent(pageHtml('<div class="app"><header>ГИММИ</header><nav id="workNav" '+(width>=1280?'':'hidden')+'></nav><div class="page-back-row-v50"><button class="back-arrow-v50">←</button></div><main id="main"><section class="page active" id="profile"><h2>Кабинет</h2></section></main></div>'));
   await page.evaluate(() => Promise.all(document.querySelector('#profile').getAnimations().map(a => a.finished.catch(() => {}))));
   const r=await page.evaluate(()=>{let a=document.querySelector('.back-arrow-v50').getBoundingClientRect(),h=document.querySelector('h2');return {gap:Math.round(h.getBoundingClientRect().left+parseFloat(getComputedStyle(h).paddingLeft)-a.right), arrow:a.right}});
   check('882 arrow '+width, r.gap>=8&&r.gap<=12,r);
  }
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});
   const labels=['Идёт спор','Сделка отменена','Сделка завершена','Подтверди дату','Согласуй передачу','Согласуй доставку','Подтверди условия','Ждём продавца','Ждём покупателя','Уточни условия','Уточни срок','Ждём поступления','Ждём начала работы','Начни работу','Продавец готовит','Подготовь заказ','Заказ готов','Заказ отправлен','Ждём получения','Идёт работа','Отметь готовность','Проверь результат','Заверши сделку','Ждём завершения','Пока нет ответа'];
   await page.setContent(pageHtml(cap(labels[0])));
   const measured=await page.evaluate(labels=>labels.map(label=>{const b=document.querySelector('.g-cap-tx b');b.textContent=label;return {label,w:b.clientWidth,sw:b.scrollWidth,h:b.clientHeight,sh:b.scrollHeight,cap:document.querySelector('.g-cap').getBoundingClientRect().width}}),labels);
   for(const r of measured)check('884 '+width+' '+r.label,r.w+1>=r.sw&&r.h+1>=r.sh,r);
  }
  for(const width of [320,360,390,430,768,1280]){
   await page.setViewportSize({width,height:844});
   await page.setContent(pageHtml('<article class="card wish-card wcard-v152" style="width:min(100%, '+(width>=768?310:width-32)+'px)"><div class="wish-top wtop-v152"><span class="pill-v152">Строительство и ремонт</span><span class="chip state-chip-v121" aria-label="Ждём предложений" data-short-v54="Ждёт цен"><span class="full-v54">Ждём предложений</span></span></div></article>'));
   const r=await page.evaluate(()=>{const a=document.querySelector('.pill-v152').getBoundingClientRect(),b=document.querySelector('.chip').getBoundingClientRect();return {left:Math.round(b.left-a.left),top:Math.round(b.top-a.top),sw:b.width, short:getComputedStyle(document.querySelector(".full-v54")).display === "none"}});
   check('885 align '+width,(r.top<20||Math.abs(r.left)<=1) && (width>=430 || (r.short && r.sw<110)),r);
  }
  for(const width of [1100,1440,1920]){
   await page.setViewportSize({width,height:900});
   await page.setContent(pageHtml('<div class="app"><header>ГИММИ</header><main id="main"><section class="page active" id="catalog"><div class="catalog-tools-v37"><input class="field" placeholder="Поиск"><button>Фильтры</button></div><div id="catalogRequests"><article class="card wish-card wcard-v152"><div class="wish-top wtop-v152"><span class="pill-v152">Электроника</span><span class="chip state-chip-v121" data-short-v54="Есть 2"><span class="full-v54">Выбери предложение</span></span></div><div class="whead-v152"><div class="wtxt-v152"><h3><button class="wtitle-v152">Холодильник двухкамерный</button></h3><p class="wloc-v152"><span>Екатеринбург</span></p><div class="wish-meta wfacts-v152"><div class="wish-budget"><b>1 234 567 ₽</b></div></div></div><div class="wphoto-v152">Фото</div></div><div class="wish-activity-v32"><b>2 предложения</b><span>Последний ответ продавца: 29.12, 12:00</span></div><div data-wact-v152 class="wacts-v152"><button class="btn primary-v152">Смотреть</button></div><button class="wshare-v164">Поделиться</button></article></div></section></main></div>'));
   const r=await page.evaluate(()=>{let a=document.querySelector('.catalog-tools-v37').getBoundingClientRect(),b=document.querySelector('#catalogRequests').getBoundingClientRect(),c=document.querySelector('.pill-v152'),d=document.querySelector('.wish-activity-v32>span');return {delta:Math.abs(a.right-b.right),cut:c.scrollWidth-c.clientWidth,last:d.scrollWidth-d.clientWidth,cat:c.getBoundingClientRect().width,status:document.querySelector('.wtop-v152').getBoundingClientRect().width}});
   check('887 search and category '+width,r.delta<=2&&r.cut<=1&&r.last<=1,r);
  }
  for(const width of [320,360]){
   await page.setViewportSize({width,height:844});
   await page.setContent(pageHtml('<section class="page active"><button class="offer-row-v164" data-action="wish-row"><span class="offer-pic-v164"></span><span class="offer-text-v164"><strong>Холодильник двухкамерный новый</strong><small>Ищет предложения</small></span><span class="offer-sum-v164"><b>до 1 234 567 ₽</b><small>3 предложения</small></span></button></section>'));
   const r=await page.evaluate(()=>{const e=document.querySelector('strong'),n=e.firstChild;const range=document.createRange();range.setStart(n,0);range.setEnd(n,'Холодильник'.length);return {firstWordLines:range.getClientRects().length,display:getComputedStyle(e.closest('button')).display}});
   check('888 word '+width,r.firstWordLines===1,r);
  }
  for(const width of [390,1280]){
   await page.setViewportSize({width,height:width===390?844:720});
   const buttons=Array.from({length:44},(_,i)=>'<button class="btn" style="display:block;margin:10px 0;width:100%">Действие '+i+'</button>').join('');
   await page.setContent(pageHtml('<div class="app"><header>ГИММИ</header><main id="main"><section class="page active" id="catalog"><div class="catalog-tools-v37"><input class="field" placeholder="Поиск"><button class="btn">Фильтры</button></div>'+buttons+'</section></main>'+cap('Подтверди условия')+'<nav class="bottom">Меню</nav></div>'));
   await page.evaluate(()=>{const root=document.documentElement;root.dataset.dealCapsule='';root.style.setProperty('--header-h-v77',document.querySelector('header').offsetHeight+'px');root.style.setProperty('--search-h-v77',document.querySelector('.catalog-tools-v37').offsetHeight+'px')});
   await page.locator('#catalog > button').first().focus();
   let covered=[];
   for(const key of [...Array(22).fill('Tab'),...Array(22).fill('Shift+Tab')]){
    await page.keyboard.press(key);await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const r=await page.evaluate(()=>{let e=document.activeElement;if(!e.matches('#catalog > button'))return true;let r=e.getBoundingClientRect();return [r.left+4,r.left+r.width/2,r.right-4].some(x=>{const el=document.elementFromPoint(x,r.top+r.height/2);return el===e||e.contains(el)}) ? null : e.textContent});
    if(typeof r==='string')covered.push(r);
   }
   check('892 keyboard '+width,!covered.length,covered);
  }
  for(const width of [1024,1440]){
   await page.setViewportSize({width,height:900});
   const columns=['Неделя','Желаний','С предложением за 24 ч','Первое предложение','Ждут ответа','Предложений на желание','Выбран продавец','Активные продавцы','Вернувшиеся покупатели'];
   await page.setContent(pageHtml('<div class="app"><header>ГИММИ</header><main id="main"><section class="page active" id="admin"><div class="c156"><div data-c156-body><section class="c156-card"><div class="c156-wrap"><table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody><tr>'+columns.map((c,i)=>'<td>'+(i?'12 345':'30.12.2026')+'</td>').join('')+'</tr></tbody></table></div></section></div></div></section></main></div>'));
   const r=await page.evaluate(()=>{const t=document.querySelector('.c156-wrap'),h=t.querySelector('th');return {scroll:t.scrollWidth-t.clientWidth,client:t.clientWidth,table:t.querySelector("table").offsetWidth,admin:document.querySelector("#admin").offsetWidth,wrap:getComputedStyle(h).whiteSpace,shadow:getComputedStyle(t).backgroundImage}});
   check('905 table '+width,r.wrap==='normal' && (width===1440?r.scroll<=1:r.shadow.includes('linear-gradient')),r);
  }
 }finally{await browser.close()}
 assert.deepEqual(failures,[]);
})().catch(err=>{console.error(err);process.exitCode=1});
