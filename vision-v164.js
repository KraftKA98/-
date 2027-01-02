(()=>{
 'use strict';
 const root=document.documentElement,theme=document.getElementById('themeToggleV78');
 if(!theme)return;
 const icon=document.getElementById('visionToggle');
 gimmiCore.style('vision-v164',`
html[data-vision] #home #wishInputV64{min-height:2.5em;padding-block:6px}
html[data-vision] #home .wf-short-v164 ol{flex-direction:column;align-items:flex-start;gap:8px}
html[data-vision] #home .wf-short-v164 ol li{width:auto;flex:none}
html[data-vision] #home .wf-short-v164 ol li::before,html[data-vision] #home .wf-short-v164 ol li::after{content:none}
html[data-vision] #home .wf-short-v164 ol li{list-style:decimal inside}
html[data-vision] #home .social-feed{grid-template-columns:minmax(0,1fr);grid-auto-rows:auto}
html[data-vision] #home .social-feed .card{height:auto;max-height:none;grid-column:auto}
html[data-vision] #home .wish-budget .unit-near-v122{height:auto;max-height:none;line-height:1.35}
#visionToggle{position:relative}
#visionToggle[aria-pressed=true]{outline:2px solid currentColor;outline-offset:-3px}
#visionToggle[aria-pressed=true]::after{content:"✓";position:absolute;right:1px;top:0;font-size:14px;line-height:1}
@media(max-width:379px){.app>header .brand>:not(.brand-g-v74){display:none}.app>header .brand{width:44px;min-width:44px;padding:0}}
#visionPanel{margin:auto;width:min(92vw,420px);max-height:88dvh;overflow:auto;border:2px solid;border-radius:var(--radius-card,1rem);padding:18px;background:var(--v-bg);color:var(--v-fg);font-size:clamp(18px,var(--v-text,18px),22px);line-height:1.35;overflow-wrap:anywhere}
#visionPanel::backdrop{background:#0009}
#visionPanel h2{font-size:1.15em;line-height:1.2;margin:0 0 12px}
#visionPanel label{display:flex;gap:10px;align-items:center;min-height:52px}
#visionPanel input{width:24px;height:24px;flex:none;accent-color:var(--v-fg)}
#visionPanel :is(select,button){width:100%;min-height:52px;font:inherit;border:2px solid;border-radius:var(--radius-btn,.75rem);padding:6px;background:var(--v-bg);color:var(--v-fg)}
#visionPanel button{margin-top:12px;background:var(--v-fg);color:var(--v-bg)}
:root{--v-bg:white;--v-fg:#111}
:root[data-theme-v78=dark]{--v-bg:#0f1512;--v-fg:white}
html[data-vision]{--v-text:var(--vision-size);--fs-13:var(--v-text);--fs-14:var(--v-text);--fs-16:var(--v-text);--fs-18:var(--v-text);--fs-22:max(22px,var(--v-text))}
html[data-vision] :is(main,.page,#modal) :where(p,li,small,span,b,label,summary,button,input,select,textarea,a,strong,.muted,.small):not(svg *){font-size:var(--v-text);line-height:1.35;overflow-wrap:anywhere;white-space:normal;min-width:0;max-width:100%;-webkit-line-clamp:unset}
html[data-vision] :is(.page,#modal) :is(button,summary,select,input:not([type=checkbox],[type=radio]),textarea){min-height:44px;height:auto;white-space:normal;max-width:100%}
html[data-vision] :is(.page,#modal) :is(h1,h2,h3){overflow-wrap:anywhere;line-height:1.2}
html[data-vision] #home .want-v64{min-height:2.5em;padding-block:4px}
html[data-vision] :is(#catalog,#meet,#activity,#inbox,#profile) :is(div,section,article,form,fieldset){min-width:0;max-width:100%;overflow-wrap:anywhere}
html[data-vision] :is(#catalog,#meet) :is(div,nav):has(>button[data-section],>button[data-meet-scope]){display:flex;flex-direction:column;align-items:stretch;height:auto}
html[data-vision] #home .want-v64::after{content:none}
html[data-vision] :is(#catalog,#meet,#activity) :is(.tabs,.catalog-tools-v37){display:flex;flex-direction:column;align-items:stretch;gap:6px;height:auto}
html[data-vision] :is(#catalog,#meet,#activity) .tabs .tab{width:100%;line-height:1.35;font-size:var(--v-text);flex-wrap:wrap}
html[data-vision] #catalog .smart-search-v58,html[data-vision] #catalog #search{width:100%;min-width:100%}
html[data-vision] .row:not(.vision-tools){flex-wrap:wrap}
html[data-vision] nav.bottom{height:auto;min-height:78px;align-items:stretch}
html[data-vision] nav.bottom button{height:auto;padding-inline:0;font-size:14px;line-height:1.15;white-space:normal;overflow-wrap:anywhere;min-width:0;min-height:44px}
html[data-vision] :focus-visible,#visionPanel :focus-visible,#visionToggle:focus-visible{outline:3px solid var(--v-fg);outline-offset:2px;box-shadow:0 0 0 5px var(--v-bg)}
html[data-contrast] :is(body,.app,header,.page,nav.bottom,#modal,.card,.g-wish,button,input,textarea,select,summary,label){background:var(--v-bg);color:var(--v-fg);border-color:var(--v-fg)}
html[data-contrast] :is(p,small,span,b,strong,a,h1,h2,h3,em,.muted,.small){color:var(--v-fg);opacity:1;-webkit-text-fill-color:currentColor;background:var(--v-bg)}
html[data-contrast] :is(input,textarea)::placeholder{color:var(--v-fg);opacity:1}
html[data-contrast] button{outline:1px solid currentColor;outline-offset:-1px}
html[data-contrast] :is(button.active,button[aria-selected=true]){text-decoration:underline}
`,'screens');
 const key='gimmi.vision.v1';
 let state='010';
 try{state=localStorage.getItem(key)||state}catch{state='010'}
 const box=document.createElement('dialog');
 box.id='visionPanel';box.setAttribute('aria-labelledby','visionHeading');
 box.innerHTML=`<h2 id="visionHeading">Режим для слабовидящих</h2>
<label><input type="checkbox" id="visionOn">Включить режим</label>
<label for="visionSize">Размер текста</label>
<select id="visionSize"><option value="0">Крупный · 18</option><option value="1">Очень крупный · 22</option><option value="2">200% · 32</option></select>
<label><input id="visionContrast" type="checkbox">Высокий контраст</label><p>Можно увеличивать страницу двумя пальцами.</p><button type="button" class="btn">Готово</button>`;
 document.body.append(box);
 const [on,strong]=box.querySelectorAll('input'),size=box.querySelector('select');
 const wish=document.getElementById('wishInputV64');
 const example=wish?.placeholder;
 function apply(value){
  state=/^[01][012][01]$/.test(value)?value:'010';
  on.checked=state[0]==='1';size.value=state[1];strong.checked=state[2]==='1';
  if(wish)wish.placeholder=on.checked?'Я хочу…':example;
  icon.setAttribute('aria-pressed',String(on.checked));
  root.toggleAttribute('data-vision',on.checked);
  root.toggleAttribute('data-contrast',strong.checked&&on.checked);
  root.style.setProperty('--vision-size',['18px','22px','32px'][+size.value]);
  box.querySelector('p').hidden=!on.checked;
  try{localStorage.setItem(key,state)}catch{box.dataset.storage='session'}
 }

 box.querySelector('button').addEventListener('click',()=>box.close());
 box.addEventListener('close',()=>icon.focus());
 box.addEventListener('change',e=>{
  if(e.target!==on)on.checked=true;
  apply(Number(on.checked)+size.value+Number(strong.checked));
  window.dispatchEvent(new CustomEvent('visionchange',{detail:state}));
 });
 apply(state);
})();
