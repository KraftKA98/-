/* ГИММИ 151 (CL-018): раздел «Мои покупки» (загружается лениво из demand-v151.js).
   Сводка (потрачено, подтверждённая экономия, активные гарантии), расходы по месяцам и категориям, лента покупок-карточек
   с документами, гарантией и действиями, исполненные желания. Данные — только функции public.gimmi_demand_*_v151.
   Документы лежат в приватной корзине gimmi-docs-v151; скачивание — по подписанной ссылке на 2 минуты. */
(() => {
  'use strict';
  const BUCKET = 'gimmi-docs-v151',
    MAX = 10 * 1024 * 1024,
    LINK_SECONDS = 120;
  const TYPES = {
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/heic': 'heic',
    'image/heif': 'heic'
  };
  const KINDS = [
    ['receipt', 'Чек'],
    ['warranty', 'Гарантийный талон'],
    ['invoice', 'Счёт или накладная'],
    ['act', 'Акт'],
    ['photo', 'Фото товара'],
    ['other', 'Другой документ']
  ];
  const KIND = Object.fromEntries(KINDS);
  const STATUS = {
    completed: ['Завершена', 'done'],
    selected: ['В процессе', 'active'],
    cancelled: ['Отменена', 'off']
  };
  const HOW = { deal: 'Сделка через ГИММИ', bought_here: 'Отмечено: купил здесь', elsewhere: 'Нашлось в другом месте' };
  const rub = gimmiCore.rub;
  const day = v =>
    v
      ? new Date(String(v).length === 10 ? v + 'T12:00:00' : v).toLocaleDateString('ru-RU', {
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        })
      : '';
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const stampNow = () => (typeof accountStampV29 === 'function' ? accountStampV29() : user?.id || '');
  const stillMine = s => (typeof accountCurrentV29 === 'function' ? accountCurrentV29(s) : (user?.id || '') === s);
  const errText = e => (e && (e.message || e.error_description)) || 'Не получилось. Попробуй ещё раз.';
  let state = { data: null, tab: 'purchases', root: null, stamp: null, busy: false };

  async function rpc(name, args) {
    const { data, error } = await db.rpc(name, args || {});
    if (error) throw error;
    return data;
  }

  /* ---------- Загрузка и отрисовка ---------- */
  async function render(root) {
    state.root = root;
    if (!user) {
      root.innerHTML =
        '<div class="dm-empty-v151"><h2>Войди, чтобы увидеть свои покупки</h2><p>Здесь собираются покупки, чеки и гарантии.</p><button class="btn" type="button" data-on-click="openAuth()">Войти</button></div>';
      root.removeAttribute('aria-busy');
      return;
    }
    const stamp = (state.stamp = stampNow());
    try {
      const [data] = await Promise.all([rpc('gimmi_demand_overview_v151'), gimmiCore.lazy('rows-v164.js', () => window.gimmiRows)]);
      if (!stillMine(stamp) || !root.isConnected) return;
      state.data = data;
      paint();
    } catch (e) {
      if (!stillMine(stamp) || !root.isConnected) return;
      root.removeAttribute('aria-busy');
      root.innerHTML = `<div class="dm-empty-v151"><h2>Раздел временно недоступен</h2><p>${esc(errText(e))}</p><button class="btn ghost" type="button" data-dm-retry>Повторить</button></div>`;
      root.querySelector('[data-dm-retry]').onclick = () => render(root);
    }
  }
  /* RPC возвращает полный список своих покупок. Ставка без часов — не сумма.
     Пересчитываем только расходы из известных итогов, не меняя число сделок. */
  function knownExpenses(d) {
    const unknown = (d.purchases || []).filter(p=>gimiPriceUnitV122.dealRate(p) != null);
    if (!unknown.length) return d;
    const complete = d.purchases.filter(p=>p.status === 'completed' && gimiPriceUnitV122.dealRate(p) == null && p.offer_price != null);
    const months = new Map(), categories = new Map();
    const cutoff = new Date(d.today || new Date().toISOString().slice(0,10));
    cutoff.setUTCFullYear(cutoff.getUTCFullYear()-1);
    const mKey = p=>p.completed_at?.slice(0,7);
    function add(map,key,p) {
      const row = map.get(key) || { total:0, count:0 };
      row.total += Number(p.offer_price);
      row.count++;
      map.set(key,row);
    }
    for (const p of complete) {
      if (p.completed_at && new Date(p.completed_at)>cutoff) add(months,mKey(p),p);
      add(categories,p.category,p);
    }
    return { ...d,
      stats:{...d.stats, spent_total:complete.reduce((a,p)=>a+Number(p.offer_price),0),
        savings_total:complete.reduce((a,p)=>a+Number(p.savings?.amount||0),0), savings_count:complete.filter(p=>p.savings?.amount).length,
        missing_total:unknown.filter(p=>p.status==='completed').length},
      months:[...months].sort(([a],[b])=>a.localeCompare(b)).map(([month,row])=>({month,...row})),
      categories:[...categories].sort((a,b)=>b[1].total-a[1].total).map(([category,row])=>({category,...row})) };
  }
  function paint() {
    const root = state.root,
      d = state.data && knownExpenses(state.data);
    if (!root || !d) return;
    root.removeAttribute('aria-busy');
    const P = d.purchases || [],
      F = d.fulfilled || [],
      s = d.stats || {};
    if (!P.length && !F.length) {
      root.innerHTML = emptyMarkup();
      bindEmpty(root);
      return;
    }
    root.innerHTML = `<p class="dm-lead-v151">Покупки, чеки и гарантии — в одном месте. Раздел видишь только ты; документы сделки — ты и продавец.</p>
      ${tilesMarkup(s)}${spendMarkup(d)}
      <div class="dm-tabs-v151" role="tablist" aria-label="Разделы">
        <button type="button" role="tab" id="dmTabP" aria-controls="dmPanelV151" aria-selected="${state.tab === 'purchases'}" data-dm-tab="purchases">Покупки <span>${P.length}</span></button>
        <button type="button" role="tab" id="dmTabF" aria-controls="dmPanelV151" aria-selected="${state.tab === 'fulfilled'}" data-dm-tab="fulfilled">Исполненные желания <span>${F.length}</span></button>
      </div>
      <div id="dmPanelV151" role="tabpanel" aria-labelledby="${state.tab === 'purchases' ? 'dmTabP' : 'dmTabF'}" class="dm-list-v151">${state.tab === 'purchases'
        ? (P.length ? P.map(cardMarkup).join('') : '<p class="dm-none-v151">Покупок через ГИММИ пока нет — здесь появятся сделки, когда ты выберешь продавца.</p>') : F.length ? F.map(fulfilledMarkup).join('') : '<p class="dm-none-v151">Исполненных желаний пока нет.</p>'}</div>`;
    bind(root);
  }
  function emptyMarkup() {
    const voice = typeof window.openWishVoiceV151 === 'function';
    return `<div class="dm-empty-v151 dm-welcome-v151">
      <div class="dm-art-v151" aria-hidden="true"><i></i><i></i><i></i></div>
      <h2>Здесь будут твои покупки</h2>
      <p>Когда ты выберешь продавца по своему желанию, сделка появится здесь: сколько потрачено, подтверждённая экономия, чеки и документы, сроки гарантии с напоминаниями.</p>
      <ol class="dm-steps-v151"><li><b>Опиши желание</b> — что нужно, бюджет и город.</li><li><b>Сравни предложения</b> продавцов и выбери лучшее.</li><li><b>Храни чеки и гарантию</b> здесь — напомним, когда гарантия будет заканчиваться.</li></ol>
      <div class="dm-actions-v151"><button class="btn primary-v56" type="button" data-dm-new>Создать желание</button>${voice ? '<button class="btn ghost" type="button" data-dm-voice>' + uiIcon('mic') + 'Сказать голосом</button>' : ''}</div>
    </div>`;
  }
  function bindEmpty(root) {
    root.querySelector('[data-dm-new]')?.addEventListener('click', () => openRequest());
    root
      .querySelector('[data-dm-voice]')
      ?.addEventListener('click', () => window.openWishVoiceV151({ source: 'demand' }));
  }
  function tilesMarkup(s) {
    const n = Number(s.completed_count || 0),
      saved = Number(s.savings_total || 0),
      soon = Number(s.warranties_soon || 0);
    return `<div class="dm-tiles-v151">
      <section class="dm-tile-v151"><h2>Потрачено</h2><p class="dm-num-v151">${rub(s.spent_total)}</p><p class="dm-sub-v151">${n ? `${n} ${plural(n, 'завершённая покупка', 'завершённые покупки', 'завершённых покупок')}` : 'Завершённых покупок пока нет'}${s.active_count ? ` · ${s.active_count} в процессе` : ''}${s.missing_total ? ' · Без известного итога: ' + s.missing_total : ''}</p></section>
      <section class="dm-tile-v151 dm-save-v151"><h2>Подтверждённая экономия <button type="button" class="dm-info-v151" aria-expanded="false" aria-controls="dmSaveHowV151" data-dm-info aria-label="Как считается экономия">?</button></h2>
        <p class="dm-num-v151">${saved > 0 ? rub(saved) : '—'}</p><p class="dm-sub-v151">${saved > 0 ? `по ${s.savings_count} ${plural(Number(s.savings_count), 'покупке', 'покупкам', 'покупкам')}` : 'Пока не с чем честно сравнить'}</p>
        <p class="dm-how-v151" id="dmSaveHowV151" hidden>Считаем только по завершённым сделкам, где по тому же желанию пришло не меньше двух предложений других продавцов: медиана их цен минус цена выбранного. «Скидки от рекомендованной цены» и предположения не учитываем — если сравнить не с чем, экономию не показываем.</p></section>
      <section class="dm-tile-v151"><h2>Активные гарантии</h2><p class="dm-num-v151">${Number(s.warranties_active || 0)}</p><p class="dm-sub-v151">${soon ? `${soon} ${plural(soon, 'заканчивается', 'заканчиваются', 'заканчиваются')} в течение 30 дней` : 'Напомним за 30 и за 7 дней до окончания'}</p></section>
    </div>`;
  }
  function spendMarkup(d) {
    const months = d.months || [],
      cats = d.categories || [];
    if (!months.length && !cats.length) return '';
    const today = new Date((d.today || new Date().toISOString().slice(0, 10)) + 'T12:00:00');
    const list = [];
    for (let i = 11; i >= 0; i--) {
      const t = new Date(today.getFullYear(), today.getMonth() - i, 1);
      list.push(t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0'));
    }
    const byMonth = Object.fromEntries(months.map(m => [m.month, m]));
    const max = Math.max(1, ...months.map(m => Number(m.total)));
    const label = k => new Date(k + '-15T12:00:00').toLocaleDateString('ru-RU', { month: 'short' }).slice(0, 3);
    const full = k => gimmiCore.month(k + '-15T12:00:00');
    const catMax = Math.max(1, ...cats.map(c => Number(c.total)));
    /* Аудит 116, п. 691: на телефоне график свёрнут в строку — до самих покупок один экран; на широком экране раскрыт. */
    return `<details class="dm-spend-v151"${innerWidth > 640 ? ' open' : ''}><summary role="heading" aria-level="2">Расходы по месяцам</summary><p class="small muted">Только завершённые сделки, по цене сделки, без доставки.</p>
      <div class="dm-chart-v151" role="img" aria-label="Расходы по месяцам за последний год">${list
        .map(k => {
          const m = byMonth[k],
            v = m ? Number(m.total) : 0;
          return `<div class="dm-col-v151" title="${esc(full(k))}: ${v ? rub(v) + ' · ' + m.count + ' ' + plural(m.count, 'покупка', 'покупки', 'покупок') : 'покупок нет'}"><span class="dm-bar-v151${v ? '' : ' zero'}" style="--h:${v ? Math.max(4, Math.round((v / max) * 100)) : 0}%"></span><small>${esc(label(k))}</small></div>`;
        })
        .join('')}</div>
      ${
        cats.length
          ? `<ul class="dm-cats-v151">${cats
              .slice(0, 6)
              .map(
                c =>
                  `<li><span class="dm-cat-name-v151">${esc(c.category)}</span><span class="dm-cat-bar-v151"><i style="--w:${Math.max(3, Math.round((Number(c.total) / catMax) * 100))}%"></i></span><b>${rub(c.total)}</b></li>`
              )
              .join('')}</ul>`
          : ''
      }
      <details class="dm-table-v151"><summary>Показать таблицей</summary><table><thead><tr><th scope="col">Месяц</th><th scope="col">Покупок</th><th scope="col">Сумма</th></tr></thead><tbody>${months
        .slice()
        .reverse()
        .map(m => `<tr><td>${esc(full(m.month))}</td><td>${m.count}</td><td>${rub(m.total)}</td></tr>`)
        .join('')}</tbody></table></details>
    </details>`;
  }

  /* ---------- Карточка покупки ---------- */
  function warrantyMarkup(p) {
    const w = p.warranty || {},
      buyer = p.status !== 'cancelled';
    if (!w.ends_on)
      return `<div class="dm-warranty-v151 none"><div class="dm-w-text-v151"><b>Гарантия</b><span>Срок не указан в условиях предложения</span></div>${buyer ? `<button type="button" class="dm-link-v151" data-dm-warranty="${p.deal_id}">Указать срок</button>` : ''}</div>`;
    const left = Number(w.days_left),
      start = new Date((w.start || w.ends_on) + 'T12:00:00'),
      end = new Date(w.ends_on + 'T12:00:00');
    const total = Math.max(1, Math.round((end - start) / 864e5)),
      frac = Math.max(0, Math.min(1, left / total));
    const cls = left < 0 ? 'over' : left <= 7 ? 'urgent' : left <= 30 ? 'soon' : 'ok';
    const text =
      left < 0
        ? `Закончилась ${day(w.ends_on)}`
        : `до ${day(w.ends_on)} · ${left === 0 ? 'последний день' : 'осталось ' + left + ' ' + plural(left, 'день', 'дня', 'дней')}`;
    return `<div class="dm-warranty-v151 ${cls}"><div class="dm-w-text-v151"><b>Гарантия${w.source === 'offer' && w.months ? ' · ' + w.months + ' мес.' : w.source === 'manual' ? ' · указана тобой' : ''}</b><span>${esc(text)}</span></div>
      <div class="dm-meter-v151" role="meter" aria-label="Оставшийся срок гарантии" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${Math.max(0, left)}" aria-valuetext="${esc(text)}"><i style="--p:${Math.round(frac * 100)}%"></i></div>
      ${buyer ? `<button type="button" class="dm-link-v151" data-dm-warranty="${p.deal_id}">Изменить</button>` : ''}</div>`;
  }
  function savingsMarkup(p) {
    if (gimiPriceUnitV122.dealRate(p) != null) return '';
    const s = p.savings || {};
    if (s.amount)
      return `<span class="dm-saved-v151" title="Медиана ${s.compared} других предложений по этому желанию — ${rub(s.median)}">Экономия ${rub(s.amount)}</span>`;
    return '';
  }
  function savingsNote(p) {
    if (gimiPriceUnitV122.dealRate(p) != null) return '';
    const s = p.savings || {};
    if (s.amount)
      return `<p class="dm-note-v151">Экономия подтверждена: медиана ${s.compared} ${plural(Number(s.compared), 'другого предложения', 'других предложений', 'других предложений')} по этому желанию — ${rub(s.median)}.</p>`;
    if (s.reason === 'few_offers')
      return `<p class="dm-note-v151 muted">Экономию не показываем: по этому желанию было ${s.compared ? 'только одно другое предложение' : 'одно предложение'} — не с чем честно сравнить.</p>`;
    if (s.reason === 'not_cheaper')
      return '<p class="dm-note-v151 muted">Экономии нет: выбранное предложение не дешевле медианы других — ты выбирал по условиям.</p>';
    return '';
  }
  function docsMarkup(docs, { canUpload, role, dealId, service }) {
    const kind = k => (service && k === 'photo' ? 'Фото результата' : KIND[k] || 'Документ');
    const items = (docs || [])
      .map(
        x => x.removed_at ? `<li class="dm-doc-v151"><span class="dm-doc-main-v151"><b>Документ убран</b><small>${esc(day(x.removed_at))}</small></span></li>` : `<li class="dm-doc-v151"><span class="dm-doc-ico-v151 ${/pdf/.test(x.mime) || /\.pdf$/.test(x.path) ? 'pdf' : 'img'}" aria-hidden="true">${/pdf/.test(x.mime) || /\.pdf$/.test(x.path) ? 'PDF' : 'IMG'}</span>
      <span class="dm-doc-main-v151"><b>${esc(x.title || kind(x.kind))}</b><small>${esc(kind(x.kind))} · ${x.mine ? 'твой' : x.by === 'seller' ? 'от продавца' : 'от покупателя'} · ${esc(day(x.created_at))}${x.size ? ' · ' + Math.max(1, Math.round(x.size / 1024)) + ' КБ' : ''}</small></span>
      <button type="button" class="dm-mini-v151" data-dm-open="${esc(x.path)}" aria-label="Открыть ${esc(x.title || 'документ')}">Открыть</button>${x.mine ? `<button type="button" class="dm-mini-v151 del" data-dm-del="${x.id}" data-dm-path="${esc(x.path)}" aria-label="Удалить ${esc(x.title || 'документ')}">Удалить</button>` : ''}</li>`
      )
      .join('');
    const hint =
      role === 'seller'
        ? 'Приложи чек, гарантийный талон или накладную — покупатель увидит их в своём разделе «Мои покупки».'
        : 'PDF, JPG, PNG или HEIC до 10 МБ. Видят только участники сделки.';
    return `<div class="dm-docs-v151"><h4>Чеки и документы${docs?.length ? ` <span>${docs.length}</span>` : ''}</h4>${items ? `<ul>${items}</ul>` : '<p class="dm-none-v151 small">Документов пока нет.</p>'}
      ${
        canUpload
          ? `<div class="dm-upload-v151"><label class="sr-only" for="dmKind-${dealId}">Тип документа</label><select class="field" id="dmKind-${dealId}" data-dm-kind>${KINDS.map(([k]) => `<option value="${k}">${kind(k)}</option>`).join('')}</select>
        <label class="btn ghost dm-file-v151"><input type="file" accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif" data-dm-file="${dealId}">＋ Добавить файл</label></div><p class="small muted">${hint}</p>`
          : ''
      }</div>`;
  }
  /* Аудит 116, п. 691: покупка — строкой того же вида, что личные списки; гарантия, чеки и действия — по нажатию.
     Гарантия, которая кончается за 30 дней, видна в самой строке. */
  const brief = at => { const d = new Date(at); return at ? d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }).replace(/\.| г/g, '') : ''; };
  const more = new Set(); // какие покупки раскрыты: после загрузки чека раздел рисуется заново
  function row(key, { title, category, facts, note, sum, side, body }) {
    const g = window.gimmiRows;
    return `<details class="dm-card-v151 g-line-group"${key}><summary class="g-line g-line-open">${g.pic(category, title)}<span class="g-line-text"><b role="heading" aria-level="3">${esc(title)}</b><small>${esc(g.dot(facts))}</small>${note
      ? `<small class="is-you">${esc(note)}</small>` : ''}</span><span class="g-line-sum">${sum ? `<b>${sum}</b>` : ''}<small>${esc(side)}</small></span></summary><div class="dm-more-v165">${body}</div></details>`;
  }
  function cardMarkup(p) {
    const left = p.status !== 'cancelled' && p.warranty?.ends_on ? Number(p.warranty.days_left) : -1;
    return row(` data-dm-deal="${p.deal_id}"${more.has(p.deal_id) ? ' open' : ''}`, {
      title: p.title, category: p.category, facts: [p.seller_name, brief(p.completed_at || p.selected_at)],
      note: left >= 0 && left <= 30 ? `Гарантия: ${left ? 'осталось ' + gimmiCore.plural(left, 'день', 'дня', 'дней') : 'последний день'}` : '',
      sum: p.offer_price != null ? esc(gimiPriceUnitV122.dealPriceText(p, true)) : '—', side: (STATUS[p.status] || [p.status])[0],
      body: `<div class="dm-price-v151">${Number(p.quantity) > 1 ? `<span>${p.quantity} шт.</span>` : ''}${savingsMarkup(p)}<span>${esc(day(p.completed_at || p.selected_at))} · ${esc(p.category)}${p.city ? ' · ' + esc(p.city) : ''}</span></div>
      ${savingsNote(p)}
      ${p.status === 'cancelled' ? '' : warrantyMarkup(p)}
      <div data-dm-wedit="${p.deal_id}" hidden></div>
      ${docsMarkup(p.documents, { canUpload: p.status !== 'cancelled', role: 'buyer', dealId: p.deal_id })}
      <footer class="dm-acts-v151"><button type="button" class="btn ghost" data-dm-repeat="${p.deal_id}">↻ Повторить желание</button>${p.status === 'completed' && p.seller_name
        ? `<button type="button" class="btn ghost" data-dm-rebuy="${p.deal_id}">Купить снова у ${esc(p.seller_name)}</button>` : ''}${p.status === 'completed' ? `<button type="button" class="btn ghost" data-dm-sell="${p.deal_id}">Продать</button>` : ''}<button type="button" class="btn ghost" data-dm-deal-open="${p.deal_id}">Сделка</button></footer>` });
  }
  const fulfilledMarkup = f => row('', { title: f.title, category: f.category, facts: [HOW[f.how] || 'Исполнено', brief(f.closed_at), f.city], sum: '', side: 'Исполнено',
    body: `<footer class="dm-acts-v151"><button type="button" class="btn ghost" data-dm-repeat-req="${f.request_id}">↻ Повторить желание</button></footer>` });

  /* ---------- Действия ---------- */
  function bind(root) {
    for (const d of root.querySelectorAll('[data-dm-deal]')) d.addEventListener('toggle', () => (d.open ? more.add(d.dataset.dmDeal) : more.delete(d.dataset.dmDeal)));
    root.querySelectorAll('[data-dm-tab]').forEach(b =>
      b.addEventListener('click', () => {
        state.tab = b.dataset.dmTab;
        paint();
        root.querySelector(`[data-dm-tab="${state.tab}"]`)?.focus();
      })
    );
    root.querySelector('[data-dm-tab]')?.parentElement.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      state.tab = state.tab === 'purchases' ? 'fulfilled' : 'purchases';
      paint();
      root.querySelector(`[data-dm-tab="${state.tab}"]`)?.focus();
    });
    const info = root.querySelector('[data-dm-info]');
    if (info)
      info.addEventListener('click', () => {
        const t = root.querySelector('#dmSaveHowV151');
        t.hidden = !t.hidden;
        info.setAttribute('aria-expanded', String(!t.hidden));
      });
    root.querySelectorAll('[data-dm-rebuy]').forEach(b =>
      b.addEventListener('click', () => {
        const p = state.data.purchases.find(x => x.deal_id === b.dataset.dmRebuy);
        if (!p) return;
        repeatWish(p, { deal: p.deal_id, seller: p.seller_name });
      })
    );
    root
      .querySelectorAll('[data-dm-repeat]')
      .forEach(b =>
        b.addEventListener('click', () => repeatWish(state.data.purchases.find(p => p.deal_id === b.dataset.dmRepeat)))
      );
    root.querySelectorAll('[data-dm-repeat-req]').forEach(b =>
      b.addEventListener('click', () => {
        const f = state.data.fulfilled.find(x => x.request_id === b.dataset.dmRepeatReq);
        repeatWish({
          title: f.title,
          category: f.category,
          city: f.city,
          budget: f.budget,
          request_description: f.description,
          quantity: f.quantity
        });
      })
    );
    root
      .querySelectorAll('[data-dm-sell]')
      .forEach(b =>
        b.addEventListener('click', () => openResale(state.data.purchases.find(p => p.deal_id === b.dataset.dmSell)))
      );
    root
      .querySelectorAll('[data-dm-deal-open]')
      .forEach(b => b.addEventListener('click', () => openDealFlow(b.dataset.dmDealOpen)));
    root
      .querySelectorAll('[data-dm-warranty]')
      .forEach(b => b.addEventListener('click', () => warrantyEditor(b.dataset.dmWarranty)));
    bindDocs(root, () => render(state.root));
  }
  function bindDocs(scope, refresh) {
    scope
      .querySelectorAll('[data-dm-open]')
      .forEach(b => b.addEventListener('click', () => openDoc(b, b.dataset.dmOpen)));
    scope
      .querySelectorAll('[data-dm-del]')
      .forEach(b => b.addEventListener('click', () => deleteDoc(b, b.dataset.dmDel, b.dataset.dmPath, refresh)));
    scope
      .querySelectorAll('[data-dm-file]')
      .forEach(input => input.addEventListener('change', () => upload(input, refresh)));
  }
  async function openDoc(button, path) {
    if (button.disabled) return;
    // Окно открываем сразу (иначе Safari заблокирует), ссылку подставляем после проверки прав.
    let win = null;
    try {
      win = window.open('', '_blank');
    } catch {
      win = null;
    }
    button.disabled = true;
    try {
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, LINK_SECONDS);
      if (error || !data?.signedUrl) throw error || Error('Документ недоступен');
      if (win) {
        try {
          win.opener = null;
        } catch {
          /* окно уже чужого происхождения */
        }
        win.location.href = data.signedUrl;
      } else location.assign(data.signedUrl);
    } catch (e) {
      if (win) win.close();
      toast('Документ недоступен: ' + errText(e));
    } finally {
      button.disabled = false;
    }
  }
  async function deleteDoc(button, id, path, refresh) {
    if (button.disabled || !confirm('Удалить документ? Его перестанет видеть и второй участник сделки.')) return;
    button.disabled = true;
    try {
      const removed = await rpc('gimmi_demand_doc_delete_v151', { p_id: id });
      await db.storage
        .from(BUCKET)
        .remove([removed || path])
        .catch(() => {});
      toast('Документ удалён');
      await refresh();
    } catch (e) {
      toast(errText(e));
      button.disabled = false;
    }
  }
  async function upload(input, refresh) {
    const file = input.files && input.files[0],
      dealId = input.dataset.dmFile;
    input.value = '';
    if (!file) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const mime = TYPES[file.type]
      ? file.type
      : ext === 'pdf'
        ? 'application/pdf'
        : ['jpg', 'jpeg'].includes(ext)
          ? 'image/jpeg'
          : ext === 'png'
            ? 'image/png'
            : ['heic', 'heif'].includes(ext)
              ? 'image/heic'
              : '';
    if (!mime) return toast('Подходят PDF, JPG, PNG или HEIC');
    /* п. 562: фото сжимается при очистке, поэтому исходник принимается до 25 МБ; PDF — до 10 МБ, как раньше */
    if (file.size > (mime === 'application/pdf' ? MAX : 25 * 1048576))
      return toast(mime === 'application/pdf' ? 'Файл больше 10 МБ — уменьши его или сохрани в PDF' : 'Фото больше 25 МБ — выбери другой снимок');
    if (!file.size) return toast('Файл пустой');
    const box = input.closest('.dm-docs-v151'),
      kind = box?.querySelector('[data-dm-kind]')?.value || 'receipt';
    const label = input.closest('label');
    label?.classList.add('busy');
    input.disabled = true;
    const stamp = stampNow();
    const title =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[\r\n]+/g, ' ')
        .trim()
        .slice(0, 120) || KIND[kind];
    try {
      // Early feedback only. Storage policies and short-lived URLs remain mandatory.
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!stillMine(stamp)) return;
      const head = String.fromCharCode(...bytes.slice(0, 24));
      const valid =
        mime === 'application/pdf'
          ? /^%PDF-\d\.\d/.test(head)
          : mime === 'image/png'
            ? head.startsWith('\x89PNG\r\n\x1a\n')
            : mime === 'image/jpeg'
              ? head.startsWith('\xff\xd8\xff')
              : /^....ftyp(heic|heix|hevc|hevx|mif1|msf1)/s.test(head);
      if (!valid) return toast('Содержимое файла не соответствует формату');
      if (
        mime === 'application/pdf' &&
        /\/(JavaScript|JS|Launch|EmbeddedFile|OpenAction)\b/i.test(new TextDecoder('latin1').decode(bytes))
      )
        return toast('Выбери PDF без сценариев, вложений и автоматических действий');
      /* п. 562: фото чека уходит без места съёмки и данных телефона; HEIC превращается в JPEG или честно отклоняется */
      const files = await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles);
      const ready = mime === 'application/pdf' ? file : await files.clean(file, 10);
      if (!stillMine(stamp)) return;
      const path = `${dealId}/${crypto.randomUUID()}.${TYPES[ready.type]}`;
      const { error } = await db.storage
        .from(BUCKET)
        .upload(path, ready, { contentType: ready.type, upsert: false, cacheControl: '0' });
      if (error) throw Error((await files.why(BUCKET, path)) || 'Хранилище не приняло файл. Повтори попытку');
      await files.verify(BUCKET, path); /* вторая линия: сервер пересобирает снимок и сверяет начало PDF */
      try {
        await rpc('gimmi_demand_doc_add_v151', { p_deal_id: dealId, p_path: path, p_kind: kind, p_title: title });
      } catch (e) {
        await db.storage
          .from(BUCKET)
          .remove([path])
          .catch(() => {});
        throw e;
      }
      if (!stillMine(stamp)) return;
      toast('Документ сохранён · виден участникам сделки');
      await refresh();
    } catch (e) {
      toast('Не удалось загрузить: ' + errText(e));
    } finally {
      label?.classList.remove('busy');
      input.disabled = false;
    }
  }
  function warrantyEditor(dealId) {
    const p = state.data.purchases.find(x => x.deal_id === dealId),
      host = state.root.querySelector(`[data-dm-wedit="${dealId}"]`);
    if (!p || !host) return;
    if (!host.hidden) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    const start = (p.completed_at || p.selected_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const plus = m => {
      const d = new Date(start + 'T12:00:00');
      d.setMonth(d.getMonth() + m);
      return d.toISOString().slice(0, 10);
    };
    host.hidden = false;
    host.innerHTML = `<form class="dm-wform-v151"><label class="fieldset"><span class="fieldlabel">Гарантия действует до</span><input class="field" type="date" name="ends" min="${start}" value="${esc(p.warranty?.ends_on || plus(12))}" required></label>
      <div class="dm-chips-v151" role="group" aria-label="Быстрый выбор от даты покупки">${[6, 12, 24, 36].map(m => `<button type="button" data-plus="${plus(m)}">${m} мес.</button>`).join('')}</div>
      <div class="dm-actions-v151"><button class="btn" type="submit">Сохранить</button>${p.warranty?.source === 'manual' ? '<button class="btn ghost" type="button" data-reset>Вернуть срок из условий</button>' : ''}<button class="btn ghost" type="button" data-cancel>Отмена</button></div>
      <p class="small muted">Напомним за 30 и за 7 дней до окончания.</p></form>`;
    const form = host.querySelector('form');
    host.querySelectorAll('[data-plus]').forEach(b =>
      b.addEventListener('click', () => {
        form.elements.ends.value = b.dataset.plus;
      })
    );
    host.querySelector('[data-cancel]').addEventListener('click', () => {
      host.hidden = true;
      host.innerHTML = '';
    });
    const save = async value => {
      const btns = form.querySelectorAll('button');
      btns.forEach(b => (b.disabled = true));
      try {
        await rpc('gimmi_demand_warranty_set_v151', { p_deal_id: dealId, p_ends_on: value });
        toast(value ? 'Срок гарантии сохранён' : 'Срок гарантии — из условий предложения');
        await render(state.root);
      } catch (e) {
        toast(errText(e));
        btns.forEach(b => (b.disabled = false));
      }
    };
    host.querySelector('[data-reset]')?.addEventListener('click', () => save(null));
    form.addEventListener('submit', e => {
      e.preventDefault();
      save(form.elements.ends.value);
    });
    form.elements.ends.focus();
  }
  /* CL2-UX-12: «Купить снова у продавца» — после публикации повторного желания зовём продавца прошлой сделки первым.
     Новый аудит, п. 652: приглашение принадлежит форме, которую открыла кнопка, и её черновику (поле rebuy), а не времени:
     закрыл форму и опубликовал другое желание — никого не зовём. До публикации его видно строкой, крестик её убирает. */
  let rebuy = null; // { state — состояние этой формы, deal, seller, group }
  const groupOf = category => (typeof categoryGroup === 'function' && categoryGroup(category)?.[1]) || '';
  function inviteLine(form) {
    const row = document.createElement('p'),
      other = rebuy.group && groupOf(form.elements.category?.value) !== rebuy.group;
    row.className = 'dm-invite-v164';
    row.dataset.rebuyLine = '';
    row.innerHTML = other
      ? '<span>Раздел другой — прошлого продавца не зовём</span>'
      : `<span>Позовём первым: <b>${esc(rebuy.seller)}</b></span><button type="button" aria-label="Не звать: ${esc(rebuy.seller)}">×</button>`;
    row.querySelector('button')?.addEventListener('click', () => {
      invite(form, '');
      if (wishPreviewV42?.form === form) wishPreviewV42.fingerprint = previewFingerprintV42(form, wishPreviewV42.state);
      form.dispatchEvent(new Event('input', { bubbles: true }));
    });
    return row;
  }
  function invite(form, value) {
    form.querySelectorAll('[data-rebuy-line], [name=rebuy]').forEach(node => node.remove());
    rebuy = null;
    let data = null;
    try {
      data = JSON.parse(value || 'null');
    } catch (e) {
      gimmiCore.report('rebuy-field', 'demand-page-v151', e); // испорченный черновик — просто никого не зовём
    }
    if (!data?.deal || !data.seller || !form.isConnected) return;
    rebuy = { ...data, state: requestEditorState };
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = 'rebuy';
    field.value = value;
    form.prepend(field, inviteLine(form));
    form.dispatchEvent(new Event('input', { bubbles: true })); // черновик запоминает приглашение
    if (form.dataset.rebuyBound) return;
    form.dataset.rebuyBound = '1';
    /* Последний экран перед публикацией: строка — над кнопкой «Подтвердить и опубликовать». */
    form.addEventListener('submit', () =>
      setTimeout(() => {
        // проверку формы запускает обработчик документа — он сработает после этого
        const at = rebuy && form.elements.rebuy && form.querySelector('.preview-actions-v42');
        if (at && !at.parentNode.querySelector('[data-rebuy-line]')) at.before(inviteLine(form));
      })
    );
  }
  gimmiCore.hooks.on(
    'request:published',
    async ({ id }) => {
      const r = rebuy;
      if (r?.state?.id !== id) return;
      rebuy = null;
      try {
        const res = await rpc('gimmi_rebuy_v157', { p_deal: r.deal, p_request: id });
        if (res?.ok) toast(`${r.seller} получит уведомление первым`);
        else if (res?.reason === 'other') toast('Раздел другой — прошлого продавца не позвали');
      } catch (e) {
        gimmiCore.report('rebuy', 'demand-page-v151', e);
        toast('Желание опубликовано, но продавца позвать не удалось');
      }
    },
    { module: 'demand-page-v151' }
  );
  // Кнопки на странице завершённой сделки (чат): данные прошлого желания читаем из базы.
  async function repeatFromDeal(el, withSeller) {
    const d = (typeof deals !== 'undefined' ? deals : []).find(x => x.id === el.dataset.deal);
    if (!d) return;
    try {
      const [{ data, error }, seller] = await Promise.all([
        db
          .from('requests')
          .select('title,category,city,budget,description,quantity')
          .eq('id', d.request_id)
          .maybeSingle(),
        withSeller ? publicUserV149(d.seller_id).catch(e => void gimmiCore.report('rebuy-name', 'demand-page-v151', e)) : null
      ]);
      if (error) throw error;
      if (!data) return toast('Прошлое желание не найдено');
      repeatWish({ ...data, request_description: data.description }, withSeller && { deal: d.id, seller: seller?.name || 'продавец прошлой сделки' });
    } catch (e) {
      gimmiCore.report('deal-repeat', 'demand-page-v151', e);
      toast('Не удалось открыть повтор желания');
    }
  }
  function repeatWish(p, call) {
    if (!p) return;
    let prefill = {
      title: p.title,
      category: p.category,
      city: p.city,
      budget: p.budget,
      quantity: p.quantity || 1,
      description: ''
    };
    try {
      if (typeof requestEditPrefill === 'function')
        prefill = {
          ...prefill,
          ...requestEditPrefill({
            title: p.title,
            category: p.category,
            city: p.city,
            budget: p.budget,
            description: p.request_description || '',
            quantity: p.quantity || 1
          })
        };
    } catch {
      /* старый формат описания */
    }
    delete prefill.id;
    delete prefill.revision;
    delete prefill.status;
    if (prefill.details) delete prefill.details.deadline; // прошлый срок уже неактуален
    const before = requestEditorState;
    openRequest(prefill);
    const form = requestEditorState !== before && document.querySelector('#modal form');
    if (call && form) invite(form, JSON.stringify({ ...call, group: groupOf(p.category) }));
    toast('Желание заполнено по прошлой покупке — проверь цену и срок');
  }

  /* ---------- «Продать ранее купленное»: подходящие желания других покупателей ---------- */
  const words = s => [
    ...new Set(
      String(s || '')
        .toLowerCase()
        .replace(/ё/g, 'е')
        .replace(/[^a-zа-я0-9]+/g, ' ')
        .split(' ')
        .filter(w => w.length >= 2 && !/^(гб|тб|для|или|под|без|новый|новая|новое|черный|белый|серый)$/.test(w))
    )
  ];
  function queryFrom(title) {
    return String(title || '')
      .split(',')[0]
      .replace(/\s\d+\s?(ГБ|ТБ)(?![а-яёa-z0-9]).*$/i, '')
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .join(' ');
  }
  async function openResale(p) {
    if (!p) return;
    const stamp = stampNow();
    modal({
      title: 'Продать ранее купленное',
      body: `<section class="dm-resale-v151" data-workspace-private><p class="small muted">«${esc(p.title)}». В ГИММИ не выставляют объявления: покупатели сами пишут, что ищут. Ниже — открытые желания, где может подойти твой товар.</p><div id="dmResaleListV151" class="loader">Ищем подходящие желания…</div></section>`
    });
    const host = $('dmResaleListV151');
    try {
      const { data, error } = await db
        .from('requests')
        .select('id,title,category,city,budget,created_at,buyer_id,status,is_hidden,expires_at')
        .eq('category', p.category)
        .eq('status', 'open')
        .neq('buyer_id', user.id)
        .order('created_at', { ascending: false })
        .limit(60);
      if (error) throw error;
      if (!stillMine(stamp) || !host.isConnected) return;
      const want = words(p.title),
        now = Date.now();
      const rows = (data || [])
        .filter(r => !r.is_hidden && (!r.expires_at || Date.parse(r.expires_at) > now))
        .map(r => ({ r, score: words(r.title).filter(w => want.includes(w)).length }))
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score || Date.parse(b.r.created_at) - Date.parse(a.r.created_at))
        .slice(0, 8);
      host.className = '';
      host.innerHTML =
        (rows.length
          ? `<ul class="dm-match-v151">${rows.map(({ r }) => `<li><span><b>${esc(r.title)}</b><small>${esc(r.city)} · бюджет до ${rub(r.budget)}</small></span><button type="button" class="btn" data-dm-offer="${r.id}">Предложить цену</button></li>`).join('')}</ul>`
          : '<p class="dm-none-v151">Сейчас открытых желаний на такой товар нет.</p>') +
        subscribeMarkup(p, !rows.length);
      host.querySelectorAll('[data-dm-offer]').forEach(b =>
        b.addEventListener('click', () => {
          const id = b.dataset.dmOffer;
          if (requests.some(r => r.id === id) && typeof openOffer === 'function') openOffer(id);
          else showRequest(id);
        })
      );
      bindSubscribe(host, p);
    } catch (e) {
      if (host.isConnected) {
        host.className = '';
        host.textContent = errText(e);
      }
    }
  }
  function subscribeMarkup(p, open) {
    return `<details class="dm-subs-v151"${open ? ' open' : ''}><summary>${uiIcon('bell')}Сообщать о новых таких желаниях</summary>
      <form data-dm-subscribe><label class="fieldset"><span class="fieldlabel">Что искать в желаниях</span><input class="field" name="query" maxlength="120" required value="${esc(queryFrom(p.title))}"></label>
      <label class="fieldset"><span class="fieldlabel">Город (пусто — все города)</span><input class="field" name="city" maxlength="100" value="${esc(p.city || '')}"></label>
      <p class="small muted">Категория: ${esc(p.category)}. Подписка — это обычный сохранённый поиск: уведомления придут в колокольчик, управлять ими можно в «Сохранённых поисках».</p>
      <button class="btn block" type="submit">Подписаться</button><p class="small" role="alert"></p></form></details>`;
  }
  function bindSubscribe(host, p) {
    const form = host.querySelector('[data-dm-subscribe]');
    if (!form) return;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = form.querySelector('button'),
        alert = form.querySelector('[role=alert]');
      if (btn.disabled) return;
      btn.disabled = true;
      alert.textContent = '';
      const query = form.elements.query.value.trim(),
        city = form.elements.city.value.trim();
      try {
        const group = typeof categoryGroup === 'function' ? categoryGroup(p.category) : null;
        const categories = group && group[1] === p.category ? [p.category, ...group[2]] : [p.category];
        const { error } = await db
          .from('saved_searches')
          .insert({
            user_id: user.id,
            name: ('Продам: ' + query).slice(0, 80),
            category: p.category,
            categories,
            query,
            query_keys: [],
            city,
            brand: '',
            brand_keys: [],
            model: '',
            model_keys: [],
            min_budget: null,
            max_budget: null
          });
        if (error) throw error;
        form.innerHTML =
          '<p class="dm-okmsg-v151">Готово! Сообщим, когда появится желание на такой товар. <button type="button" class="dm-link-v151" data-dm-saved>Сохранённые поиски</button></p>';
        form.querySelector('[data-dm-saved]').addEventListener('click', () => openSavedSearches());
      } catch (err) {
        alert.textContent = typeof savedSearchError === 'function' ? savedSearchError(err) : errText(err);
        btn.disabled = false;
      }
    });
  }

  /* ---------- Окно сделки: документы для покупателя и продавца ---------- */
  async function dealDocs(box, dealId, service) {
    const stamp = stampNow();
    const load = async () => {
      try {
        const d = await rpc('gimmi_demand_deal_docs_v151', { p_deal_id: dealId });
        if (!stillMine(stamp) || !box.isConnected) return;
        box.innerHTML =
          docsMarkup(d.documents, { canUpload: d.can_upload, role: d.role, dealId, service })
            .replace('<h4>', '<h3>')
            .replace('</h4>', '</h3>') +
          (d.role === 'buyer'
            ? '<button type="button" class="dm-link-v151" data-dm-goto>Все чеки и гарантии — в «Моих покупках»</button>'
            : '');
        box.querySelector('[data-dm-goto]')?.addEventListener('click', () => window.openDemandV151());
        bindDocs(box, load);
      } catch (e) {
        if (box.isConnected) box.innerHTML = `<h3>Чеки и документы</h3><p class="small muted">${esc(errText(e))}</p>`;
      }
    };
    await load();
  }

  window.demandPageV151 = { render, dealDocs, repeatFromDeal, invite, _state: state };
})();
