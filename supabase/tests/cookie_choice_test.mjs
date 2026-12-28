import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const source = readFileSync('cookie-choice.js','utf8');
const html = '<section id="gimmiCookieChoice" hidden><button data-cookie-necessary>Нет</button><button data-cookie-accept>Да</button></section><button data-cookie-settings>Настройки</button>';
const create = ({saved, old = false} = {}) => {
  const dom = new JSDOM(html,{url:'https://example.test/',runScripts:'outside-only'});
  const w = dom.window;
  w.HTMLElement.prototype.scrollIntoView = () => { throw Error('п. 694: страница не должна ехать к плашке'); };
  /* jsdom не умеет <dialog>: показываем и закрываем как браузер */
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  if(saved) w.localStorage.setItem('gimmi_cookie_choice',JSON.stringify(saved));
  if(old) w.localStorage.setItem('gimmi_first_visit_v156','"old"');
  w.eval(source);
  w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
  return w;
};
const choose = (w,key) => w.document.querySelector('[data-cookie-'+key+']').click();
const w = create({old:true});
const panel = w.document.querySelector('section');
assert.equal(w.gimmiCookies.analytics(),false);
assert.equal(w.localStorage.getItem('gimmi_first_visit_v156'),null);
assert.equal(panel.hidden,false);
assert.equal(w.document.documentElement.hasAttribute('data-gimmi-cookie-hide'),false);
choose(w,'necessary');
assert.equal(panel.hidden,true);
assert.equal(w.gimmiCookies.analytics(),false);
assert.equal(JSON.parse(w.localStorage.gimmi_cookie_choice).analytics,false);
/* Аудит 116, п. 694: «Настройки cookie» — окно с тем же текстом и теми же двумя кнопками; плашка наверху не появляется */
const win = () => w.document.querySelector('dialog'), names = root => [...root.querySelectorAll('[data-cookie-necessary],[data-cookie-accept]')].map(b => b.textContent).join('|');
w.document.querySelector('[data-cookie-settings]').click();
assert.equal(panel.hidden,true);
assert.equal(win().open,true);
assert.equal(names(win()),names(panel));
win().querySelector('.close').click();
assert.equal(win(),null);
assert.equal(w.gimmiCookies.analytics(),false); // закрыли без выбора — выбор прежний
w.document.querySelector('[data-cookie-settings]').click();
w.gimmiCookies.open();
assert.equal(w.document.querySelectorAll('dialog').length,1);
win().querySelector('[data-cookie-accept]').click();
assert.equal(win(),null);
assert.equal(w.gimmiCookies.analytics(),true);
assert.equal(panel.hidden,true);
const saved=JSON.parse(w.localStorage.gimmi_cookie_choice);
const reload=create({saved});
assert.equal(reload.gimmiCookies.analytics(),true);
assert.equal(reload.document.documentElement.hasAttribute('data-gimmi-cookie-hide'),true);
assert.equal(reload.document.querySelector('section').hidden,true);
reload.localStorage.setItem('gimi_device_v143','id');
reload.localStorage.setItem('gimmi_session_day_v164','today');
reload.localStorage.setItem('gimmi_utm_sent_v156:account','true');
reload.gimmiCookies.open();
reload.document.querySelector('dialog [data-cookie-necessary]').click();
assert.equal(reload.gimmiCookies.analytics(),false);
for (const key of ['gimi_device_v143','gimmi_session_day_v164','gimmi_utm_sent_v156:account']) assert.equal(reload.localStorage.getItem(key),null);
// Аудит 116, п. 729: на сервер об отказе сообщает только явное нажатие; редакция и время выбора доступны для записи в журнал.
{
  const x = create(), seen = [];
  x.addEventListener('gimmi:cookie-choice', e => seen.push([e.detail.analytics, e.detail.chosen]));
  assert.equal(x.gimmiCookies.choice(), null);
  choose(x,'accept'); choose(x,'necessary');
  x.dispatchEvent(new x.StorageEvent('storage',{key:'gimmi_cookie_choice'}));
  assert.deepEqual(seen,[[true,true],[false,true],[false,false]]);
  assert.equal(x.gimmiCookies.choice().revision,'2026-12-27');
  assert.ok(Date.now()-x.gimmiCookies.choice().at<60000);
}
assert.equal(create({saved:{...saved,revision:'old'}}).gimmiCookies.analytics(),false);
assert.equal(create({saved:{...saved,at:Date.now()-181*86400000}}).gimmiCookies.analytics(),false);
/* п. 694: на «Документах» — та же строка и тот же текст, что в плашке главной */
const part = file => readFileSync(file,'utf8').match(/<section id="gimmiCookieChoice"[\s\S]*?<\/section>/)?.[0].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
assert.ok(part('docs.html') && part('docs.html') === part('index.src.html'));
assert.match(readFileSync('docs.html','utf8'),/<button[^>]*data-cookie-settings>Настройки cookie<[\s\S]*cookie-choice\.js/);
for (const file of ['gimmi-v156.js','metrics-v153.js','extras-v143.js']) assert.match(readFileSync(file,'utf8'),/gimmiCookies\?\.analytics\(\)/);

/* Новый аудит, п. 741: старый сборщик скорости (health-v149.js) — до выбора и после отказа времени не отправляет; сбои — без времени. */
{
  const code = readFileSync('health-v149.js','utf8');
  const run = (steps) => {
    const h = create(), sent = [], late = [];
    Object.assign(h,{sent,late,setTimeout:fn=>{late.push(fn);return 1},requestIdleCallback:fn=>fn()});
    h.eval(`var db={},configured=true,user=null,mode='home',comfortRpcV54=async()=>1,tradeRpcV55=async()=>1,$=()=>document.body,
      gimmiCore={hooks:{on(){}},actions:{on(){}},report(){}},matchMedia=()=>({matches:true}),marketV149=(a,d)=>(sent.push(d),Promise.resolve());`+code+';window.sample=sampleV149');
    steps(h); late.forEach(fn=>fn());
    return sent.map(x=>x.task+':'+x.ms+':'+x.error);
  };
  assert.deepEqual(run(w=>{w.sample('catalog',530);w.sample('photo',1500)}),[]);
  assert.deepEqual(run(w=>{choose(w,'necessary');w.sample('catalog',530);w.sample('photo',1500);w.sample('message',90)}),[]);
  assert.deepEqual(run(w=>{choose(w,'necessary');w.sample('app',0,true);w.sample('message',900,true)}),['app:0:true','message:0:true']);
  assert.deepEqual(run(w=>{w.sample('photo',1500);choose(w,'accept');w.sample('photo',700);w.sample('catalog',530)}),['photo:700:false','catalog:530:false']);
  assert.deepEqual(run(w=>{choose(w,'accept');w.sample('catalog',530);w.gimmiCookies.open();choose(w,'necessary')}),[]);
}
/* Новый аудит, п. 736: кнопка «без значка» не меняется вовсе — ни в одном из двух проходов (иначе наблюдатель страницы зовёт их без конца). */
{
  assert.equal((readFileSync('index.src.html','utf8').match(/data-icon="none" data-cookie-(necessary|accept)>/g)||[]).length,2);
  const d = new JSDOM('<button class="btn" data-icon="none">Принять аналитику</button><button class="btn">Смотреть статистику</button>',{runScripts:'outside-only'}).window;
  d.requestAnimationFrame=()=>1;
  const text=readFileSync('design-v56.js','utf8'), from=text.indexOf('decorateActionIcons = function'), to=text.indexOf('function enhanceDesignV56');
  d.eval("const linePathsV56={grid:'M0 0',chart:'M1 1'},lineIconV56=()=>'<svg></svg>',actionNameV56=()=>'chart';var decorateActionIcons;"+text.slice(from,to)+';window.run=decorateActionIcons');
  const seen=[], watch=new d.MutationObserver(list=>seen.push(...list));
  watch.observe(d.document.querySelector('[data-icon]'),{childList:true,subtree:true});
  for(let i=0;i<3;i++) d.run(d.document);
  assert.equal(watch.takeRecords().length+seen.length,0,'кнопка без значка менялась');
  assert.equal(d.document.querySelectorAll('.action-icon').length,1);
}
console.log('cookie choice: default-deny, decline, opt-in, reopening, reload, withdrawal, expiration and revision OK');
