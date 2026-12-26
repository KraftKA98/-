// Keep the group's existing local pagination and use the server total for wishes.
const catalogWindowsV62=new Map();
function catalogMarkupV62(rows,kind,card){
  const page=kind==='wishes'?pagesV138.get('catalog'):null;
  /* Новый аудит, п. 523: общая лента без отбора — одно и то же окно, читается она страницами или уже загружена целиком:
     после обновления данных число показанных карточек не сбрасывается к 40. */
  const signature=JSON.stringify([accountStampV29(),kind,filterStateV54('catalog'),page&&!page.base?page.key:null,window.smartV138?.(),auctionFeedFilters.catalog]);
  let state=catalogWindowsV62.get(kind);
  if(!state||state.signature!==signature){
    state={signature,limit:40};
    catalogWindowsV62.set(kind,state);
  }
  const total=page?.total??rows.length;
  const more=loadingPageV138(page)||(total>state.limit?
    `<div class="empty page-more-v138"><p>Показано ${Math.min(state.limit,rows.length)} из ${total}</p><button class="btn ghost" type="button" ${kind==='wishes'?'data-page-more-v138':''} data-on-click="moreCatalogV62('${kind}')">Показать ещё</button></div>`:'');
  const shown=rows.slice(0,state.limit);
  if(kind==='wishes')return paintWindowV149(shown,state,card,more);
  return shown.map(card).join('')+more;
}
function moreCatalogV62(kind){
  if(kind!==catalogKindV60)return;
  const state=catalogWindowsV62.get(kind);
  if(state){
    state.limit+=40;
    if(kind==='wishes')morePageV138('catalog',state.limit);
  }
  renderCatalog();
}
