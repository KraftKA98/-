/* Navigation and cards share the same dispatch table. A mode is never a permission. */
const workspace = (() => {
  const uid = /^[0-9a-f-]{36}$/i;
  const action = (name,label,attrs='') => `<button type="button" class="btn ghost" data-work="${name}" ${attrs}>${esc(label)}</button>`;
  /* 164.3.24 (аудит, п. 007): «Создать желание» — единственное основное действие профиля, остальные разделы — строками */
  const group = items => items.map(([id,label])=>id==='create'?action(id,label).replace('btn ghost','btn'):action(id,label)).join('');
  const key = name=>'gimmi/'+user.id+'/'+name;
  const read = (name,fallback) => {try{return JSON.parse(localStorage.getItem(key(name)))??fallback}catch{return fallback}};
  const write = (name,val) => {try{localStorage.setItem(key(name),JSON.stringify(val));return true}catch{toast('Не удалось сохранить настройку');return false}};
  const seller = () => read('mode','buyer')==='seller';
  const entries = (sell = seller()) => sell ? [['matches','Радар спроса'],['offers','Мои предложения'],['deals','Сделки'],['stats','Аналитика'],['shop','Магазин'],['integrations','Интеграции']] :
    [['create','Создать желание'],['requests','Мои желания'],['offers','Предложения'],['deals','Сделки'],['favorites','Избранное'],['crowd','Мои группы'],['demand','Мои покупки']] /* «Каталог» и «Чаты» — в нижней навигации, в профиле не повторяются */;
  const ICONS={create:'plus',requests:'doc',offers:'chat',deals:'handshake',favorites:'heart',crowd:'people',demand:'bag',auctions:'hourglass',profile:'user',matches:'spark',stats:'chart',shop:'store',integrations:'link'};
  const switcher=(sell = seller())=>`<div class="switch154" role="group" aria-label="Режим кабинета">${action('buyer','Покупатель','aria-pressed="'+!sell+'"')}${action('seller','Продавец','aria-pressed="'+sell+'"')}</div>`;
  const visible = r=>r && !r.is_hidden && r.status==='open' && requestIsCurrent(r);
  const signature=r=>[r.revision,r.budget,r.expires_at,r.quantity].join('/');
  function following(){
    const items=read('watch',{}), daily=read('daily',false);
    const lines=Object.keys(items).filter(id=>uid.test(id)).map(id=>{
      const r=requests.find(x=>x.id===id);
      return `<div class="watch154" data-watch="${id}">${visible(r)?action('show',r.title):'Недоступно'}${action('stop','Отписаться')}</div>`;
    });
    if(!lines.length)return '';
    return `<details class="panel153"><summary>Отслеживаю · ${lines.length}</summary><p>Проверяем открытые желания из избранного при обновлении данных на этом устройстве.</p>${action('daily',daily?'Уведомлять раз в день':'Уведомлять об изменениях','aria-pressed="'+daily+'"')}${lines.join('')}</details>`;
  }
  function check(){
    if(!user)return;
    const items=read('watch',{}), now=Date.now();
    if(now-read('watchTime',0)<(read('daily',false)?86400000:60000))return;
    let count=0;
    for(const r of requests)if(visible(r)&&favorites.has(r.id)&&Object.hasOwn(items,r.id)&&items[r.id]!==signature(r)){
      items[r.id]=signature(r);count++;
    }
    if(count&&write('watch',items)){write('watchTime',now);toast('Изменились желания в избранном · '+count+' — открой «Отслеживаю» в профиле')}
  }
  /* 164.3.60 (аудит, п. 013): переключатель и разделы — в общей обёртке; на широком экране их показывает боковое меню
     (#workNav), как в «Моих делах», а в колонке профиля обёртка скрыта (screens-v159.css). */
  function account(){return '<div class="account-nav164">'+switcher()+'<div class="actions153">'+group(entries())+'</div></div>'+following()}
  function sync(page){
    const nav=document.getElementById('workNav');
    if(!nav)return;
    const hidden=!user||!['catalog','meet','activity','inbox','matches','owner','profile'].includes(page); // п. 636: у модератора слева — разделы модерации (admin-tools-v138.js)
    if(nav.hidden!==hidden)nav.hidden=hidden;
    if(hidden){if(nav.firstChild)nav.replaceChildren();delete nav.dataset.role;return}
    /* Аудит 164.3.117, п. 763: в кабинете продавца меню продавца — даже когда выбран «Покупатель». Сам выбор не меняется:
       в других разделах он прежний. */
    const sell=page==='matches'||seller(),role=sell?'seller':'buyer';
    if(nav.dataset.role!==role || !nav.firstChild){
      nav.dataset.role=role;
      nav.innerHTML=switcher(sell)+[...entries(sell),['auctions','Мои торги'],['profile','Профиль']].map(([id,label])=>action(id,label,`data-icon="${ICONS[id]}"`)).join('');
      counts();
    }
    /* Открытый раздел отмечен всегда: профиль, кабинет, вкладка «Моих дел» (у чатов и каталога своего пункта здесь нет — они в шапке). */
    const now=page==='activity'?activityMode:page;
    for(const b of nav.querySelectorAll(':scope>[data-work]'))if(b.dataset.work===now)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  /* DES-003: числа у разделов — те же, что на вкладках «Моих дел»; ноль не пишем. */
  let known={};
  function counts(next=known){
    known=next;
    for(const [name,n] of Object.entries(next)){
      const b=document.querySelector('#workNav[data-role=buyer]>[data-work='+name.toLowerCase()+']');if(!b)continue;
      let badge=b.querySelector('.tab-count-v56');
      if(!(n>0)){badge?.remove();continue}
      if(!badge){badge=document.createElement('span');badge.className='tab-count-v56';b.append(badge)}
      if(badge.textContent!==String(n))badge.textContent=n;
    }
  }
  function passport(r){
    if(!visible(r)||!uid.test(r.id))return '';
    const parsed=requestEditPrefill(r);
    const facts=requestFieldDefinitions(r.category).flatMap(([key,label])=>parsed.details[key]?[[label,offerField(r.description,label)]]:[]);
    const watching=user&&read('watch',{})[r.id];
    return `<details class="panel153 passport154" data-watch="${r.id}"><summary>Паспорт желания</summary>
    <h3>${esc(r.title)}</h3><dl>${[['Категория',r.category],['Бюджет',r.budget?money(r.budget):'Обсуждается'],['Город',r.city],['Марка',parsed.brand],...facts,['Желание актуально до',r.expires_at&&new Date(r.expires_at).toLocaleDateString('ru-RU')]].filter(x=>x[1]).map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join('')}</dl>
    <p>Характеристики и условия указаны в карточке. В ссылку попадёт только адрес публичной версии.</p>
    <div class="actions153">${action('share','Поделиться')}${action('qr','QR-код')}${user&&r.buyer_id!==user.id?action(watching?'stop':'watch',watching?'Отписаться':'Следить в избранном'):''}</div><div class="qr154"></div></details>`;
  }
  const routes={
    create:()=>wantV64(),shop:()=>openSellerCabinetV36(),stats:()=>openSellerStatistics(),
    integrations:()=>gimmiBizV151.openIntegrations(),demand:()=>openDemandV151(),
    auctions:()=>openMyAuctions(),pro:()=>openOwnerProStatsV193(),ops:()=>{navigate('admin');adminSwitchSection('ops')}
  };
  document.addEventListener('click',async e=>{
    const b=e.target.closest('button[data-work]');if(!b||b.disabled)return;
    const op=b.dataset.work;
    if(['home','catalog','inbox','activity','social','profile','matches','admin'].includes(op)){if(op==='activity')activityFocusV164=false;return navigate(op)}
    if(Object.hasOwn(routes,op))return routes[op]();
    if(['requests','offers','deals','favorites','crowd'].includes(op)){activityFocusV164=true;navigate('activity');return setActivityV34(op)} /* п. 406: раздел назван в заголовке */
    if(['seller','buyer'].includes(op)&&user){
      write('mode',op);sync(mode);if(mode==='profile')renderProfile();return;
    }
    if(op==='daily'&&user){write('daily',!read('daily',false));return renderProfile()}
    const host=b.closest('[data-watch]'),id=host?.dataset.watch;
    if(!uid.test(id))return;
    const r=requests.find(x=>x.id===id);
    if(op==='stop'&&user){
      const items=read('watch',{});delete items[id];if(!write('watch',items))return;
      if(host.matches('details')){b.dataset.work='watch';b.textContent='Следить в избранном'}else renderProfile();
      return;
    }
    if(!visible(r))return toast('Желание больше недоступно');
    if(op==='show')return showRequest(id);
    if(op==='share')return shareWish(id);
    if(op==='qr'){
      const box=host.querySelector('.qr154');
      if(box.childElementCount)return box.replaceChildren();
      try{
        await lazyScriptV138('qrcode-generator-1.4.4.js');
        const link=await window.publicWishLink(id);
        if(!host.isConnected||!visible(r))return;
        const qr=qrcode(0,'M');qr.addData(link);qr.make();
        box.innerHTML=qr.createSvgTag({cellSize:4,margin:16,scalable:true});
      }catch{toast('Не удалось создать QR-код')}
    }
    if(op==='watch'&&user&&r.buyer_id!==user.id){
      const actor=user.id;b.disabled=true;
      try{
        if(!favorites.has(id))await socialToggleFavorite(id,false);
        if(user?.id!==actor||!favorites.has(id))return;
        if(!write('watch',{...read('watch',{}),[id]:signature(r)}))return;
        b.dataset.work='stop';b.textContent='Отписаться';toast('Изменения появятся при обновлении данных на этом устройстве');
      }finally{b.disabled=false}
    }
  });
  return {account,passport,sync,counts,check,action,group};
})();
