// Decorative icons keep the accessible label and existing button text intact.
const actionIcons=[[/поддерж|обращени/i,'🛟'],[/вложен|файл/i,'📎'],[/создать желан|мои заявки/i,'✨'],[/я помогаю/i,'🤝'],[/мои желания/i,'✨'],[/избран|сохранить продавца/i,'♥'],[/архив покуп/i,'🛍️'],[/архив продаж/i,'📦'],[/архив/i,'🗃️'],[/подходящ|подборк/i,'🎯'],[/статист|аналитик|индекс|отчёт|отчет/i,'📊'],[/шаблон/i,'📝'],[/network|партнёр|партнер/i,'🌐'],[/магазин|каталог|импорт/i,'🏪'],[/карт|рядом|город/i,'📍'],[/скидк|автоторг|тариф|pro|business/i,'🏷️'],[/рекоменд/i,'🤝'],[/сообществ|команд/i,'👥'],[/черновик/i,'📝'],[/истори/i,'🕘'],[/телефон/i,'📱'],[/чёрн|черн|заблок|разблок/i,'🚫'],[/социальн|лент|публикац|stories/i,'📰'],[/контакт|пользовател|профил/i,'👤'],[/постоян|регуляр/i,'🔁'],[/новые возможности|бизнес-кабинет/i,'🧰'],[/выйти|выход/i,'🚪'],[/исполнен|бесплат|добро|помощ/i,'🎁'],[/жалоб|модерац|провер/i,'🛡️'],[/поиск|найти/i,'🔎'],[/чат|написать|сообщени|обсудить/i,'💬'],[/сохран|подтверд|готов|выбрать|принять|соглас/i,'✓'],[/отмен|удал|отозвать|отказ/i,'✕'],[/обнов/i,'↻'],[/поделит|ссылк/i,'🔗'],[/уведом/i,'🔔'],[/подпис/i,'➕'],[/назад|вернут/i,'←'],[/дальше|продолж/i,'→']];
// Гимми 94: изменение внутри открытого окна проверяется только в этом окне, а не по всей странице.
// Возвращает null (проверять нечего: тикнул таймер записи или полоса загрузки), #modal или document.
function mutationScopeV94(records,previous){
 if(previous===document)return document;
 const modal=document.getElementById('modal');let scope=previous||null;
 for(const r of records){
  const t=r.target.nodeType===1?r.target:r.target.parentElement;if(!t)return document;
  if(r.type!=='attributes'){
   if(t.closest('[data-upload-progress-v54]'))continue;
   if(t.matches('[data-voice-panel-v55] [role=status]')&&[...r.addedNodes,...r.removedNodes].every(n=>n.nodeType===3))continue;
  }
  if(modal&&modal.contains(t)){scope=modal;continue}
  return document;
 }
 return scope;
}
function decorateActionIcons(root=document){const buttons=[...(root.matches?.('button.btn,a.btn')?[root]:[]),...root.querySelectorAll('button.btn,a.btn')];for(const b of buttons){const text=[...b.childNodes].filter(n=>!(n.nodeType===1&&n.classList.contains('action-icon'))).map(n=>n.textContent).join('').trim();if(!/[А-Яа-яA-Za-z]/.test(text)||b.querySelector('input,select,img,svg,video')||b.classList.contains('nav'))continue;const existing=b.querySelector(':scope > .action-icon');if(!/^[А-Яа-яA-Za-z0-9]/.test(text)){existing?.remove();continue}const glyph=actionIcons.find(([pattern])=>pattern.test(text))?.[1]||'✦';if(existing){if(existing.textContent!==glyph)existing.textContent=glyph;continue}const icon=document.createElement('span');icon.className='action-icon';icon.setAttribute('aria-hidden','true');icon.textContent=glyph;b.prepend(icon)}}
function startActionIcons(){decorateActionIcons();let queued=false,scope=null;new MutationObserver(records=>{if(records.every(r=>r.target.nodeType===1&&r.target.classList?.contains('action-icon')))return;scope=mutationScopeV94(records,scope);if(!scope||queued)return;queued=true;queueMicrotask(()=>{const root=scope||document;queued=false;scope=null;decorateActionIcons(root)})}).observe(document.body,{subtree:true,childList:true,characterData:true})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startActionIcons,{once:true});else startActionIcons();
