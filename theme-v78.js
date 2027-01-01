/* Гимми 78 — кнопка «Тёмный экран» в шапке. Выбор хранится на устройстве; если хранилище недоступно, действует до перезагрузки. */
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement, host = document.querySelector('.app > header > .row');
  if (!host) return;
  /* ГИММИ 158 (AUDIT-091): пока человек сам не выбрал экран, он следует настройке системы. */
  const system = window.matchMedia?.('(prefers-color-scheme: dark)');
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const read = () => { const choice = stored(); return choice ? choice === 'dark' : !!system?.matches; };
  const meta = document.querySelector('meta[name="theme-color"]'), light = meta?.content || '#f4f1e8';
  const button = document.createElement('button');
  button.type = 'button'; button.id = 'themeToggleV78'; button.className = 'btn ghost';
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600l1.400 1.400M17 17l1.400 1.400M5.600 18.400l1.400-1.400M17 7l1.400-1.400"/></svg>';
  function apply(dark) {
    if (dark) root.dataset.themeV78 = 'dark'; else delete root.dataset.themeV78;
    // 164.3.57 (п. 002): файл тёмной темы включается сразу, без ожидания настройки системы.
    const sheet = document.querySelector('link[data-dark-v164]');
    if (sheet && dark) sheet.media = 'all';
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран');
    button.title = dark ? 'Светлый экран' : 'Тёмный экран';
    button.innerHTML = dark ? SUN : MOON;
    if (meta) meta.content = dark ? '#0f1512' : light;
  }
  button.addEventListener('click', () => { const dark = root.dataset.themeV78 !== 'dark'; apply(dark); try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* без хранилища выбор живёт до перезагрузки */ } });
  const profile = document.getElementById('headerProfileV43');
  if (profile && profile.parentElement === host) profile.before(button); else host.append(button);
  apply(read());
  system?.addEventListener?.('change', () => { if (!stored()) apply(read()); });
})();
/* Vision controls */
(()=>{
 'use strict';
 const root=document.documentElement,theme=document.getElementById('themeToggleV78');
 if(!theme||document.getElementById('visionToggle'))return;
 const key='gimmi.vision.v1';
 let state='010';
 try{state=localStorage.getItem(key)||state}catch{state='010'}
 const icon=document.createElement('button');
 icon.id='visionToggle';icon.type='button';icon.className=theme.className;
 icon.setAttribute('aria-label','Режим для слабовидящих');
 icon.setAttribute('aria-haspopup','dialog');
 icon.title='Режим для слабовидящих';
 icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="15" r="4.4"/><circle cx="18" cy="15" r="4.4"/><path d="M10.4 14q1.6-1.6 3.2 0M1.8 13.5 4 5q.5-1 2-1M22.2 13.5 20 5q-.5-1-2-1"/></svg>';
 theme.after(icon);theme.parentElement.classList.add('vision-tools');
 const box=document.createElement('dialog');
 box.id='visionPanel';box.setAttribute('aria-labelledby','visionHeading');
 box.innerHTML=`<h2 id="visionHeading">Режим для слабовидящих</h2>
<label><input type="checkbox" id="visionOn">Включить режим</label>
<label for="visionSize">Размер текста</label>
<select id="visionSize"><option value="0">Крупный · 18</option><option value="1">Очень крупный · 22</option><option value="2">Максимальный · 28</option></select>
<label><input id="visionContrast" type="checkbox">Высокий контраст</label><p>Можно увеличивать страницу двумя пальцами.</p><button type="button" class="btn">Готово</button>`;
 document.body.append(box);
 const [on,strong]=box.querySelectorAll('input'),size=box.querySelector('select');
 function apply(value){
  state=/^[01][012][01]$/.test(value)?value:'010';
  on.checked=state[0]==='1';size.value=state[1];strong.checked=state[2]==='1';
  icon.setAttribute('aria-pressed',String(on.checked));
  root.toggleAttribute('data-vision',on.checked);
  root.toggleAttribute('data-contrast',strong.checked&&on.checked);
  root.style.setProperty('--vision-size',['18px','22px','28px'][+size.value]);
  box.querySelector('p').hidden=!on.checked;
  try{localStorage.setItem(key,state)}catch{box.dataset.storage='session'}
 }
 icon.addEventListener('click',()=>box.showModal());
 box.querySelector('button').addEventListener('click',()=>box.close());
 box.addEventListener('close',()=>icon.focus());
 box.addEventListener('change',e=>{
  if(e.target!==on)on.checked=true;
  apply(Number(on.checked)+size.value+Number(strong.checked));
  window.dispatchEvent(new CustomEvent('visionchange',{detail:state}));
 });
 apply(state);
})();
