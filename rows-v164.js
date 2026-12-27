/* ГИММИ 165 (аудит 116, п. 691): личные списки — короткими строками, как предложения и архив.
   • «Избранные продавцы»: фото, имя, оценка, сделки и город; строка открывает профиль, справа — «Связаться» и сердце
     (убрал — десять секунд можно «Вернуть»).
   • «История просмотров»: фото, название, бюджет и время; строка открывает желание.
   • «Регулярные покупки»: что, как часто и когда; действия — под строкой, по нажатию.
   Вид строки .g-line — общий: им же пользуются покупки в «Моём спросе» (demand-page-v151.js).
   Файл по требованию: его загружают сами разделы (saved-sellers, personal-tools, seller-screens, demand-page). */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html, PAGE = 40;
  C.style('rows-v164', `
.g-line{display:flex;align-items:center;gap:var(--g-space-1);border-top:1px solid var(--g-line)}
.g-line-open{flex:1 1 0;min-width:0;display:flex;align-items:center;gap:var(--g-space-3);width:100%;min-height:64px;padding:var(--g-space-2) 0;border:0;background:none;color:inherit;font:inherit;text-align:left}
:is(button,summary).g-line-open{cursor:pointer}
summary.g-line-open{list-style:none;box-sizing:border-box}
summary.g-line-open::-webkit-details-marker{display:none}
.g-line-pic{position:relative;flex:none;width:48px;height:48px;display:grid;place-items:center;border-radius:var(--g-radius-sm);background:var(--g-soft);color:var(--g-green);overflow:hidden}
.g-line-pic>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.g-line-pic>svg{width:28px;height:28px}
.g-line .avatar{flex:none;width:48px;height:48px;margin:0}
.g-line-text{flex:1 1 0;min-width:0;display:grid;gap:2px}
.g-line-text>b,.g-line-text>small{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;line-height:1.3}
.g-line-text>b{font-size:var(--fs-16);font-weight:600}
.g-line-text>small{font-size:var(--fs-14);color:var(--g-muted)}
.g-line-text>small.is-you{color:var(--g-warn-ink);font-weight:600}
.g-line-text .ui-icon,.g-line-text svg{width:16px;height:16px;margin:0 0 0 4px;vertical-align:-2px;color:var(--g-green)}
.g-line-sum{flex:none;max-width:42%;display:grid;gap:2px;justify-items:end;text-align:right;font-variant-numeric:tabular-nums}
.g-line-sum>b{font-size:var(--fs-16);font-weight:600}
.g-line-sum>small{font-size:var(--fs-13);color:var(--g-muted)}
.g-line-act,.g-line-act.contact-btn-v122{flex:none;display:flex;justify-content:flex-start;align-items:center;width:44px;height:44px;min-height:44px;margin:0;padding:0;border:0;border-radius:50%;background:none;color:var(--g-green);overflow:hidden;white-space:nowrap;cursor:pointer}
.g-line-act .action-icon{flex:none;display:grid;place-items:center;width:44px;height:44px;margin:0}
.g-line-act svg{width:22px;height:22px}
.g-line-act.is-on svg{fill:currentColor}
.g-line-group{border-top:1px solid var(--g-line)}
.g-line-more{display:flex;flex-wrap:wrap;gap:var(--g-space-2);padding:0 0 var(--g-space-3)}
.g-line-group[open]>.g-line-open .g-line-sum{color:var(--g-muted)}
.g-line-open:focus-visible,.g-line-act:focus-visible{outline:3px solid var(--g-green);outline-offset:-3px}
@media(hover:hover){:is(button,summary).g-line-open:hover b,.g-line-act:hover{color:var(--g-green-2)}}`, 'screens');

  const icon = name => H.raw(`<span class="action-icon" aria-hidden="true">${uiIcon(name)}</span>`);
  const pic = (category, title, photo) => H`<span class="g-line-pic" aria-hidden="true">${H.raw(gimmiWishArtV159(category || '', title || ''))}${photo ? H`<img data-request-photo="${photo}" alt="" loading="lazy" hidden>` : ''}</span>`;
  const dot = list => list.filter(Boolean).join(' · ');

  /* ---------- Избранные продавцы ---------- */
  function seller(row) {
    const on = row.available === true, name = on ? row.display_name || 'Продавец' : 'Продавец недоступен', count = Number(row.review_count) || 0, deals = Number(row.completed_deals) || 0;
    const text = H`<span class="g-line-text"><b>${name}${on && row.business_verified ? H`${H.raw(uiIcon('check'))}<span class="sr-only"> — ИП / компания проверены</span>` : ''}</b><small>${on
      ? dot([count ? `${Number(row.average_rating).toFixed(1).replace('.', ',')} · ${C.plural(count, 'оценка', 'оценки', 'оценок')}` : 'Пока без оценок', deals ? C.plural(deals, 'сделка', 'сделки', 'сделок') : '', row.city || 'Город не указан'])
      : 'Профиль сейчас закрыт. Запись можно убрать из списка.'}</small></span>`;
    const face = H.raw(avatarMark(on && row.avatar_path, ''));
    return String(H`<article class="g-line" data-saved-seller-card="${row.seller_id}">${on
      ? H`<button type="button" class="g-line-open" data-action="line-seller" data-id="${row.seller_id}">${face}${text}</button><button type="button" class="g-line-act" aria-label="Написать" data-on-click="contactSellerV236('${row.seller_id}')">${icon('chat')}</button>`
      : H`<div class="g-line-open">${face}${text}</div>`}<button type="button" class="g-line-act is-on" aria-label="Убрать из избранных: ${name}" title="Убрать из избранных" data-action="line-unsave" data-id="${row.seller_id}" data-name="${name}">${icon('heart')}</button></article>`);
  }
  C.actions.on('line-seller', el => showSeller(el.dataset.id));
  C.actions.on('line-unsave', async el => {
    const { id, name } = el.dataset, stamp = accountStampV29();
    el.disabled = true;
    const gone = await setSavedSeller(id, false, user?.id || null, true);
    if (!accountCurrentV29(stamp)) return;
    el.disabled = false;
    if (gone) offerUndoV57(`Из избранных убрано: ${name}`, () => setSavedSeller(id, true, user?.id || null, true));
  });

  /* ---------- История просмотров ---------- */
  const when = at => { const d = new Date(at), t = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? 'сегодня, ' + t : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') + ', ' + t; };
  function visit(row, wish) {
    const line = H`${pic(wish?.category, row.title, requestPhotoPaths(wish)[0])}<span class="g-line-text"><b>${row.title}</b><small>${dot([when(row.seen_at), wish?.city])}</small></span>${wish ? H`<span class="g-line-sum"><b>${money(wish.budget)}</b></span>` : ''}`;
    return H`<div class="g-line">${row.available ? H`<button type="button" class="g-line-open" data-action="line-wish" data-id="${row.request_id}">${line}</button>` : H`<div class="g-line-open">${line}</div>`}</div>`;
  }
  /* Сервер отдаёт историю без цены и фото: их берём из самих желаний — той же выборкой, что и окно желания. */
  async function details(rows) {
    const known = new Map(requests.map(r => [r.id, r])), need = rows.filter(r => r.available && !known.has(r.request_id)).map(r => r.request_id);
    if (!need.length) return known;
    const { data, error } = await db.from('requests').select(requestFieldsV138).in('id', need);
    if (error) C.report('history-details', 'rows-v164', error); // строки остаются с названием и временем
    for (const r of data || []) known.set(r.id, r);
    return known;
  }
  async function history(host, rows) {
    const part = rows.splice(0, PAGE), known = await details(part);
    if (!host.isConnected) return;
    host.querySelector('[data-action="line-more"]')?.remove();
    host.insertAdjacentHTML('beforeend', String(H`${part.map(r => visit(r, r.available && known.get(r.request_id)))}${rows.length ? H`<button type="button" class="btn ghost block" data-action="line-more">Показать ещё</button>` : ''}`));
    host.rest691 = rows;
    queueRequestPhotos();
  }
  C.actions.on('line-wish', el => void growthOpenRequest(el.dataset.id));
  C.actions.on('line-more', el => { el.disabled = true; void history(el.parentElement, el.parentElement.rest691 || []); });

  /* ---------- Регулярные покупки ---------- */
  const repeat = r => String(H`<details class="g-line-group" name="g-repeat"><summary class="g-line g-line-open">${pic(r.category, r.title)}<span class="g-line-text"><b>${r.title}</b><small>${dot(['каждые ' + C.plural(Number(r.interval_days), 'день', 'дня', 'дней'), C.when(r.next_at, 1)])}</small></span><span class="g-line-sum"><b>${money(r.budget)}</b></span></summary>
    <div class="g-line-more"><button type="button" class="btn" data-repeat-new="${r.id}">Создать желание сейчас</button><button type="button" class="btn gray" data-on-click="socialDo(this,'recurring_delete',{id:'${r.id}'},()=>openRecurringPurchases())">Удалить график</button></div></details>`);

  window.gimmiRows = { seller, history, repeat, pic, dot };
})();
