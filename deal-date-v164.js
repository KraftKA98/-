// ГИММИ (новый аудит): окно «Дата передачи».
//  · п. 468 — предложенная дата крупно и «Подходит» одним нажатием; свою — днём и временем из готовых кнопок
//    («Другое» открывает прежнее поле), кнопка называет итог: «Предложить завтра, 27 декабря, 18:00»;
//    у завершённой и отменённой сделки дату не предлагаем — только история;
//  · п. 519 — «Где встречаемся?»: место пишется первой строкой комментария («Место: …»), база не меняется;
//    когда дата согласована — «Добавить в календарь»: вещь, день, время и место, без имени и телефона второй стороны.
// Подгружается по требованию: openDealScheduleV32 (deal-schedule-v32.js) — из сделки, чата и «Моих дел».
(() => {
  const H = gimmiCore.html, DAY = 864e5;
  const NAMES = { propose: 'Предложена дата', accept: 'Дата согласована', decline: 'Предложение отклонено', withdraw: 'Предложение отозвано', delay: 'Сообщение о задержке' };
  const TIMES = ['10:00', '12:00', '15:00', '18:00', '20:00'];
  const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  /* Комментарий к дате: первая строка «Место: …» — место встречи, остальное — слова. */
  const split = note => {
    const m = /^Место:[ \t]*([^\r\n]*)\r?\n?([\s\S]*)$/.exec(note || '');
    return m ? { place: m[1].trim(), text: m[2].trim() } : { place: '', text: (note || '').trim() };
  };
  const wordsOf = (s, at) => split(s.events.filter(e => e.kind === 'propose' && Date.parse(e.at) === Date.parse(at)).pop()?.note);
  const placeOf = (s, at) => wordsOf(s, at).place;

  gimmiCore.style(
    'deal-date-v164',
    '.g-date-now{margin:0 0 14px;padding:14px;border-radius:var(--g-radius-md,14px);background:var(--g-soft)}.g-date-now h3{margin:4px 0;font-size:var(--fs-22);overflow-wrap:anywhere}' +
      '.g-date-now .row{display:flex;flex-wrap:wrap;align-items:stretch;gap:8px;margin-top:10px}.g-date-now .btn{flex:1 1 120px}' +
      '.g-date-pick{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px;padding:0;border:0}.g-date-pick legend{padding:0;margin-bottom:6px}' +
      '.g-date-other{margin-bottom:12px}.g-date-more{margin:10px 0}.g-date-more>summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-size:var(--fs-14)}',
    'screens'
  );

  const dayLabel = i => (i === 0 ? 'Сегодня' : i === 1 ? 'Завтра' : new Date(Date.now() + i * DAY).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric' }));
  /* Выбранные день и время → момент на часах устройства; прошедшее время сегодня выбрать нельзя. */
  const moment = (day, time) => {
    const d = new Date(Date.now() + day * DAY), [h, m] = time.split(':').map(Number);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const chips = (name, list, picked) =>
    list.map(([value, label, off]) => H`<button type="button" class="chip" data-action="date-pick" data-date-${H.raw(name)}="${value}" aria-pressed="${String(value === picked)}"${H.raw(off ? ' disabled' : '')}>${label}</button>`);

  const dateTitle = d => 'Предложить ' + scheduleDateV32(d).replace(/^[СЗ]/, c => c.toLowerCase());
  function form(s) {
    const moved = !!s.agreed_at;
    return H`<h3>${moved ? 'Перенести' : 'Предложить дату'}</h3>
      <form data-date-form data-action-submit="date-send" data-day="1" data-time="18:00">
        <fieldset class="g-date-pick"><legend class="fieldlabel">День</legend>${chips('day', [0, 1, 2, 3, 4, 5].map(i => [String(i), dayLabel(i)]), '1')}</fieldset>
        <fieldset class="g-date-pick"><legend class="fieldlabel">Время</legend>${chips('time', [...TIMES.map(t => [t, t]), ['other', 'Другое']], '18:00')}</fieldset>
        <label class="fieldset g-date-other" hidden><span class="fieldlabel">Свои день и время</span><input class="field" name="at" type="datetime-local" data-action-input="date-at"></label>
        <label class="fieldset"><span class="fieldlabel">Где встречаемся? (по желанию)</span><input class="field" name="place" maxlength="120" placeholder="Вход в торговый центр, станция метро" autocomplete="off"></label>
        <p class="small muted">Адрес квартиры не пиши. Место увидите только вы двое.</p>
        ${moved ? H`<label class="fieldset"><span class="fieldlabel">Причина переноса</span><textarea class="field" name="note" maxlength="360" minlength="4" required></textarea></label>` : ''}
        <p class="qa-error" role="alert"></p>
        <button class="btn block" type="submit" data-date-submit>${dateTitle(moment(1, '18:00'))}</button>
        ${moved ? '' : H`<details class="g-date-more"><summary>Добавить комментарий</summary><textarea class="field" name="note" maxlength="360" aria-label="Комментарий"></textarea></details>`}
        <p class="small muted">Встречайся в людном месте и проверь вещь до оплаты.</p>
      </form>`;
  }

  function render(s, id) {
    const mine = s.own_proposal === true, place = at => { const p = placeOf(s, at); return p ? H`<p class="small">Место: ${p}</p>` : ''; };
    /* Аудит 119, п. 818: перенос — было, стало и причина; отказались или отозвали — остаётся прежняя дата. */
    const move = !!(s.agreed_at && s.proposal_at), why = move && wordsOf(s, s.proposal_at).text, kept = ['decline', 'withdraw'].includes(s.events.at(-1)?.kind);
    const late = s.agreed_at && new Date(s.agreed_at) < new Date() && s.active;
    return String(H`<div data-date-panel data-deal="${id}" data-rev="${s.revision}">
      ${s.proposal_at ? H`<section class="g-date-now" data-date-ask><span class="small muted">${move ? (mine ? 'Ты просишь перенести — ждём ответа' : 'Вторая сторона просит перенести') : mine ? 'Ты предложил — ждём ответа' : 'Вторая сторона предлагает'}</span>
        ${move ? H`<p class="small">Было: ${scheduleDateV32(s.agreed_at)}</p>` : ''}<h3>${move ? 'Стало: ' : ''}${scheduleDateV32(s.proposal_at)}</h3>${place(s.proposal_at)}${move && why ? H`<p class="small qa-text">Причина: ${why}</p>` : ''}
        ${s.active ? H`<div class="row">${mine ? H`<button type="button" class="btn ghost" data-action="date-do" data-do="withdraw">Отозвать</button>`
          : H`<button type="button" class="btn" data-action="date-do" data-do="accept">${move ? 'Перенести' : 'Подходит'}</button><button type="button" class="btn ghost" data-action="date-do" data-do="decline">${move ? 'Оставить прежнюю' : 'Не подходит'}</button>`}</div>` : ''}</section>` : ''}
      ${s.agreed_at ? H`<section class="g-date-now" data-date-set><span class="small muted">${move && !late ? 'Пока нет ответа, действует прежняя договорённость' : kept ? 'Остаётся прежняя дата' : 'Договорились'}</span><h3>${scheduleDateV32(s.agreed_at)}</h3>${place(s.agreed_at)}
        ${late ? H`<p class="small">Это время уже наступило. Получение подтверждается отдельно — в сделке.</p>` : ''}
        ${s.active ? H`<button type="button" class="mini-link" data-action="date-calendar">Добавить в календарь</button>` : ''}</section>` : ''}
      ${s.delay_note ? H`<p class="notice qa-text">Сообщение о задержке: ${s.delay_note}</p>` : ''}
      ${s.active ? form(s) : H`<p class="notice">${s.proposal_at || s.agreed_at ? '' : 'Дату не назначали. '}Сделка закрыта или получение уже подтверждено — новую дату не предлагаем.</p>`}
      ${s.active ? H`<p class="small muted">Время — по часам твоего устройства. Новая дата вступит в силу, когда вторая сторона согласится.</p>
      <p class="small muted">Напомним за сутки до срока и после него — в колокольчике и на телефоне. <gimmi-push-hint></gimmi-push-hint></p>` : ''}
      ${s.active && s.agreed_at ? H`<details><summary>Сообщить о задержке</summary><form data-action-submit="date-late"><label class="fieldset"><span class="fieldlabel">Что изменилось</span>
        <textarea class="field" name="note" minlength="4" maxlength="500" required></textarea></label><p class="qa-error" role="alert"></p><button class="btn ghost block" type="submit">Отправить сообщение о задержке</button></form></details>` : ''}
      <details><summary>История согласования</summary>${s.events.length ? s.events.map(e => { const n = split(e.note); return H`<article class="small schedule-event-v32"><b>${NAMES[e.kind] || e.kind}</b> · ${e.own ? 'Ты' : 'Вторая сторона'}
        <p>${scheduleDateV32(e.at)}</p>${n.place ? H`<p>Место: ${n.place}</p>` : ''}${n.text ? H`<p class="qa-text">${n.text}</p>` : ''}<span class="muted">${gimmiCore.when(e.created_at)}</span></article>`; })
        : H`<p class="small muted">Изменений даты пока нет.</p>`}</details>
      <button type="button" class="btn ghost block" data-action="deal-open" data-deal="${id}">К сделке</button></div>`);
  }

  /* Кнопка называет итог; свои день и время — в прежнем поле. */
  function sync(f) {
    const other = f.dataset.time === 'other', d = other ? new Date(f.elements.at.value) : moment(Number(f.dataset.day), f.dataset.time);
    const ok = Number.isFinite(d.getTime());
    for (const b of f.querySelectorAll('[data-date-day]')) { b.setAttribute('aria-pressed', String(!other && b.dataset.dateDay === f.dataset.day)); b.disabled = other; }
    for (const b of f.querySelectorAll('[data-date-time]')) {
      b.setAttribute('aria-pressed', String(b.dataset.dateTime === f.dataset.time));
      if (b.dataset.dateTime !== 'other') b.disabled = moment(Number(f.dataset.day), b.dataset.dateTime) < new Date(Date.now() + 6e4);
    }
    f.querySelector('.g-date-other').hidden = !other;
    f.elements.at.required = other;
    f.querySelector('[data-date-submit]').textContent = ok ? dateTitle(d) : 'Предложить дату';
    return ok ? d : null;
  }
  /* Сегодня вечером готовые часы уже прошли — ставим первое свободное время, а если его нет, завтрашний день. */
  function settle(f) {
    if (f.dataset.time === 'other' || moment(Number(f.dataset.day), f.dataset.time) > new Date(Date.now() + 6e4)) return;
    const free = TIMES.find(t => moment(Number(f.dataset.day), t) > new Date(Date.now() + 6e4));
    if (free) f.dataset.time = free;
    else f.dataset.day = String(Number(f.dataset.day) + 1);
  }

  let state = null; // данные открытого окна: для календаря
  function open(id) {
    const offer = offers.find(o => o.id === deals.find(d => d.id === id)?.offer_id),
      wish = requests.find(r => r.id === offer?.request_id);
    return growthView(wish && !offerGoodsCategory(wish.category) ? 'Дата выполнения' : 'Дата передачи', () => guidanceRpcV32('get', { deal_id: id }), s => ((state = { ...s, id }), render(s, id))).then(v => {
      const f = v?.host.querySelector('[data-date-form]');
      if (f) sync(f);
      return v;
    });
  }
  const after = (id, text) => { toast(text); return openDealFlow(id); };

  gimmiCore.actions.on('date-pick', chip => {
    const f = chip.closest('form');
    if (chip.dataset.dateDay) f.dataset.day = chip.dataset.dateDay;
    if (chip.dataset.dateTime) f.dataset.time = chip.dataset.dateTime;
    settle(f);
    sync(f);
    if (chip.dataset.dateTime === 'other') f.elements.at.focus();
  });
  gimmiCore.actions.on('date-at', input => sync(input.form));
  const send = (f, event, work) => {
    const panel = f.closest('[data-date-panel]'), id = panel.dataset.deal, stamp = accountStampV29();
    return workspaceAction({ preventDefault: () => event.preventDefault(), currentTarget: f }, async () => {
      const text = await work(id, Number(panel.dataset.rev), new FormData(f));
      if (accountCurrentV29(stamp) && f.isConnected) await after(id, text);
    });
  };
  gimmiCore.actions.on('date-send', (f, event) =>
    send(f, event, async (id, revision, data) => {
      const at = sync(f), place = String(data.get('place') || '').replace(/\s+/g, ' ').trim(), text = String(data.get('note') || '').trim();
      if (!at) throw Error('Проверь дату и время');
      if (at < new Date(Date.now() + 6e4)) throw Error('Это время уже прошло — выбери другое');
      await guidanceRpcV32('propose', gimmiCore.once(f, { deal_id: id, revision, at: at.toISOString(), note: (place ? 'Место: ' + place + '\n' : '') + text, tz: tz() })); // п. 525
      return 'Дата предложена — ждём ответа';
    })
  );
  gimmiCore.actions.on('date-late', (f, event) =>
    send(f, event, async (id, revision, data) => {
      await guidanceRpcV32('delay', gimmiCore.once(f, { deal_id: id, revision, note: String(data.get('note') || '').trim(), tz: tz() })); // п. 525
      return 'Сообщение отправлено';
    })
  );
  gimmiCore.actions.on('date-do', el => {
    const panel = el.closest('[data-date-panel]'), id = panel.dataset.deal, stamp = accountStampV29(), what = el.dataset.do;
    return workspaceBusy(el, async () => {
      await guidanceRpcV32(what, { deal_id: id, revision: Number(panel.dataset.rev), tz: tz() });
      if (accountCurrentV29(stamp) && el.isConnected) await after(id, state?.agreed_at && what !== 'accept' ? 'Остаётся прежняя дата' : { accept: 'Дата согласована', decline: 'Ответили: дата не подходит', withdraw: 'Дата отозвана' }[what]);
    });
  });

  /* ---------- п. 519: встреча в календарь телефона. В файле — вещь, время и место; имён и телефонов нет. ---------- */
  const stampIcs = d => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const escIcs = t => String(t || '').replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r?\n/g, '\\n');
  function ics(id, title, at, place) {
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GIMMI//Deal//RU', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:' + id + '@gimmi', 'DTSTAMP:' + stampIcs(Date.now()),
      'DTSTART:' + stampIcs(at), 'DTEND:' + stampIcs(Date.parse(at) + 36e5), 'SUMMARY:' + escIcs('ГИММИ: ' + title), ...(place ? ['LOCATION:' + escIcs(place)] : []),
      'DESCRIPTION:' + escIcs('Встреча по сделке на ГИММИ. Условия и чат — на сайте.'), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
  }
  /* deal — данные сделки (экран сделки) или ничего: тогда берём открытое окно даты. */
  function calendar(deal) {
    const d = deal?.card?.date, id = deal?.deal_id || state?.id, at = d?.agreed_at || state?.agreed_at;
    if (!id || !at) return;
    const title = deal?.title || requests.find(r => r.id === deals.find(x => x.id === id)?.request_id)?.title || 'Сделка';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([ics(id, title, at, deal ? d.place : placeOf(state, at))], { type: 'text/calendar;charset=utf-8' }));
    link.download = 'gimmi-vstrecha.ics';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 6e4);
    toast('Файл встречи готов — открой его, чтобы добавить в календарь');
  }
  gimmiCore.actions.on('date-calendar', () => calendar());

  window.gimmiDealDate = { open, calendar, ics };
})();
