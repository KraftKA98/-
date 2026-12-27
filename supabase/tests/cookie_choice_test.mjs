import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const source = readFileSync('cookie-choice.js','utf8');
const html = '<section id="gimmiCookieChoice" hidden><button data-cookie-necessary>Нет</button><button data-cookie-accept>Да</button></section><button data-cookie-settings>Настройки</button>';
const create = ({saved, old = false} = {}) => {
  const dom = new JSDOM(html,{url:'https://example.test/',runScripts:'outside-only'});
  const w = dom.window;
  w.HTMLElement.prototype.scrollIntoView = () => {};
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
w.document.querySelector('[data-cookie-settings]').click();
assert.equal(panel.hidden,false);
choose(w,'accept');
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
choose(reload,'necessary');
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
for (const file of ['gimmi-v156.js','metrics-v153.js','extras-v143.js']) assert.match(readFileSync(file,'utf8'),/gimmiCookies\?\.analytics\(\)/);
console.log('cookie choice: default-deny, decline, opt-in, reopening, reload, withdrawal, expiration and revision OK');
