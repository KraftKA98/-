/* ГИММИ 164 · Каталог на компьютере (аудит 116, пп. 695, 696). Файл по требованию: телефон его не скачивает,
   зовёт catalog-feed-v152.js при ширине от 1024 px. Здесь только вид — данные и действия у карточки прежние.
   • п. 696: «Списком» — одно желание в строке одной высоты, части на одних местах: рисунок · название, город, время ·
     бюджет и срок · раздел и метки · сердечко · действие. Узкая лента (рядом меню кабинета) — метки под названием,
     действие под бюджетом, сердечко на рисунке.
   • п. 695: «Вместе дешевле» — описание и «Мои группы» в левой панели, содержимое с того же пикселя, что у желаний. */
(() => {
  'use strict';
  const C = '#catalogRequests>.wcard-v152',
    one = 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis;min-width:0;max-width:100%';
  /* Правила «часть строки → место»: [что, как] — перед каждым селектором ставим карточку. */
  const rules = (card, list) => list.map(([what, css]) => what.split('|').map(x => card + x).join() + `{${css}}`).join('');
  const line = [
    [':has([open])', 'content-visibility:visible;z-index:3'],
    [' .wtxt-v152| .wfacts-v152', 'display:contents'],
    [' .wphoto-v152', 'grid-area:ph'],
    [' h3', 'grid-area:ti;align-self:end;line-height:20px'],
    [' .wtitle-v152', 'min-height:0'],
    [' .wloc-v152', 'grid-area:lo;align-self:start;flex-wrap:nowrap;line-height:18px;margin-top:2px;overflow:hidden'],
    [' .wish-budget', 'grid-area:mo;align-self:end;display:flex;flex-wrap:wrap;gap:0 6px'],
    [' .wfacts-v152>div:not(.wish-budget,.price-tools153)', 'grid-area:te;align-self:start'],
    [' .wfacts-v152>[data-wsame-v152]', 'grid-area:t4;justify-self:end;font-size:13px;line-height:18px'],
    [' .price-tools153 .wfav-v152', 'position:relative;inset:auto;grid-area:ph;place-self:start end;margin:-4px -8px 0 0'],
    [' [data-standing]', 'grid-area:lo;place-self:start end;min-height:18px;margin:2px 0 0;padding:0 8px;line-height:18px;background:var(--g-mist)'],
    /* «Ещё 4 покупателя хотят то же» — одной строкой вместо плашки */
    [' .sv151-plaque', 'grid-area:t4;flex-wrap:nowrap;min-width:0;min-height:18px;margin:0;padding:0;border:0;background:none;font-size:13px;line-height:18px'],
    [':has(.wchance-v152) .sv151-plaque', 'grid-area:t2'],
    [' .sv151-plaque-text', 'flex:0 1 auto;' + one],
    [' .sv151-plaque-price', 'flex:none;padding:0 8px'],
    [' .wtop-v152', 'grid-area:t1;margin:0;gap:0 6px;justify-content:flex-start;flex-wrap:nowrap'],
    [' .wtop-v152 .pill-v152', 'padding:0;background:none;color:var(--g-muted)'],
    [' .wtop-v152>*| .tag-v152| .wchance-v152>summary', 'min-height:18px;margin:0;padding-block:0;line-height:18px;font-size:13px'],
    [' .wtags-v152| .corp-card-v145', 'grid-area:t2;margin:0;flex-wrap:nowrap;min-width:0;overflow:hidden'],
    [' .corp-badge-v145', 'display:flex;min-height:18px;padding:0 8px;font-size:0;line-height:18px'],
    [' .corp-badge-v145::after', "content:'Для компании';font-size:13px"],
    [' .corp-line-v145| .corp-docs-v145| .quantity-v55', 'display:none'],
    [' .wslots-v152| .wish-activity-v32', 'grid-area:t3;margin:0;line-height:18px;' + one],
    [' .wish-activity-v32', 'display:flex;flex-flow:row;gap:6px;padding:0'],
    [' .wish-activity-v32>*', 'flex:0 1 auto;margin:0;font-size:13px;' + one],
    [' .wish-activity-v32>b', 'flex:none'],
    [' .wchance-v152', 'grid-area:t4;margin:0;position:relative'],
    [' .wchance-v152>summary', 'padding:0;border:0;background:none'],
    [' .wchance-v152>summary b', 'font-size:13px;font-weight:600;white-space:nowrap'],
    [' .why-v152', 'position:absolute;top:calc(100% + 4px);left:0;z-index:4;width:280px;border:1px solid var(--g-line);box-shadow:var(--shadow-2)'],
    /* одно и то же дважды не пишем: «Срочно» и «Покупка в ближайшие дни»; у торгов — своя строка со ставкой и временем */
    [':has(.wchance-v152) .tag-v152.hot|:has(.feed-auction-badge) .wslots-v152|:has(.feed-auction-badge) .wchance-v152|:has(.feed-auction-badge) .wish-activity-v32', 'display:none'],
    /* Аудит 117, п. 6: итог торгов читается целиком — переносится по словам, строка при нужде подрастает.
       В узкой ленте он занимает нижние строки под названием, рядом с ним ничего не стоит. */
    [' .feed-auction-badge', 'display:flex;flex-wrap:wrap;gap:0 8px;min-width:0;padding:0;border:0;background:none;line-height:18px'],
    [' .feed-auction-badge>*', 'font-size:13px;line-height:18px'],
    [':has(.feed-auction-badge)', 'height:auto;min-height:116px;padding-block:4px;grid-template-rows:20px 20px 18px 18px minmax(18px,auto)'],
    [' .wtags-v152:has(.feed-auction-badge)', 'grid-area:5/2/6/4;overflow:visible;align-self:start'],
    [' [data-wact-v152]|:has(.wchance-v152) [data-wact-v152]|:has(.wcount-v164) [data-wact-v152]', 'grid-area:ac;margin:0;width:auto;place-self:center stretch'],
    [' .wacts-v152 .primary-v152', 'padding:0 10px']
  ];
  const near = act => `grid-template:"ph ti ti mo" 20px "ph ti ti te" 20px "ph lo lo ac" 18px "ph t1 t2 ac" 18px "ph t3 t4 ac" 18px/64px minmax(0,1fr) fit-content(55%) ${act};height:116px`;
  const wide = act => `grid-template:"ph ti mo t1 fa ac" 18px "ph ti mo t1 fa ac" 18px "ph lo te t2 fa ac" 18px "ph lo te t3 fa ac" 18px "ph lo te t4 fa ac" 18px/64px minmax(0,1fr) 136px minmax(245px,1.15fr) 44px ${act};height:110px`;
  const compact = act => wide(act).replace('minmax(245px,1.15fr)', '164px');
  const apart = [
    [' .wloc-v152', 'flex-wrap:wrap;row-gap:0'],
    [' .wtop-v152', 'flex-wrap:wrap;justify-content:flex-start;align-items:center;align-content:center;gap:0 6px;min-width:0'],
    [' .wtop-v152 .pill-v152', 'flex:0 0 100%;white-space:normal;overflow:visible'],
    [':not(:has(.wchance-v152,.sv151-plaque,[data-wsame-v152]:not(:empty))) .wish-activity-v32:has(>b+span)', 'grid-row:4/6;display:grid;align-content:center;gap:0;white-space:normal'],
    [':not(:has(.wchance-v152,.sv151-plaque,[data-wsame-v152]:not(:empty))) .wish-activity-v32:has(>b+span)>span', 'white-space:normal;overflow:visible;text-overflow:clip'],
    [' .price-tools153 .wfav-v152', 'grid-area:fa;place-self:center;margin:0'],
    [' .wtags-v152:has(.feed-auction-badge)', 'grid-area:3/4/6/5'],
    [':has(.feed-auction-badge)', 'height:auto;min-height:110px;grid-template-rows:18px 18px 18px 18px minmax(18px,auto);row-gap:0'],
    [' .feed-auction-badge', 'display:block'],
    [' .feed-auction-badge>*', 'display:block'],
    /* меток нет — раздел и состояние своего желания занимают две верхние строки и стоят вплотную к числу предложений */
    [':not(:has(.tag-v152,.feed-auction-badge,.corp-card-v145)) .wtop-v152', 'grid-row:1/3;align-self:center;flex-wrap:wrap']
  ];
  const guest = ':not(:has(.wmore-v152,.wshare-v164))'; // у гостя одно действие — столбец уже
  gimmiCore.style('catalog-wide-v164', `@media (min-width:1024px){
#catalogRequests:has(>.wcard-v152):not([data-view-v69="grid"]){container:feed-v164/inline-size;grid-template-columns:minmax(0,1fr);gap:8px}
${C},${C}:not(:has(.wchance-v152)){${near('224px')};align-content:center;align-items:center;gap:2px 14px;padding:0 14px;contain-intrinsic-block-size:auto 116px}
${rules(C, line)}
@container feed-v164 (min-width:820px){${C + guest}{${wide('134px')};row-gap:0}${rules(C + guest, apart)}}
@container feed-v164 (min-width:960px){${C}:has(.wmore-v152,.wshare-v164){${wide('224px')};row-gap:0}${rules(C + ':has(.wmore-v152,.wshare-v164)', apart)}}
@media (min-width:1180px) and (max-width:1439.98px){
@container feed-v164 (min-width:820px){${C + guest}{${compact('134px')}}}
@container feed-v164 (min-width:960px){${C}:has(.wmore-v152,.wshare-v164){${compact('224px')}}}
}
#catalog[data-tab-v152="stars"]{position:relative}
#catalog[data-tab-v152="stars"] .phead-v152{position:absolute;top:28px;left:24px;width:var(--side-v164);padding:16px;border:1px solid var(--g-line);border-radius:var(--g-radius-lg,20px);background:var(--g-paper)}
}`, 'screens');
})();
