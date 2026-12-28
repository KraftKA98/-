gimmiCore.actions.on('departed-help', () => openSupportV30());
gimmiCore.actions.on('departed-archive', el => openDealArchive(el.dataset.role));
let growthArchive = { role: 'buyer', status: 'archive', search: '', offset: 0 };
/* Новый аудит, п. 483: окно архива (строки с фото и второй стороной, поиск при вводе, сделки удалённых аккаунтов, п. 458) —
   archive-v164.js, по требованию. */
function openDealArchive(role = 'buyer', offset = 0) {
  if (!requireAuth()) return;
  return gimmiCore.lazy('archive-v164.js', () => window.gimmiArchive).then(
    a => a.open(role, offset),
    e => { gimmiCore.report('archive', 'archives-protection', e); toast('Раздел не загрузился. Проверь интернет и нажми ещё раз.'); }
  );
}
async function openArchivedDeal(id) {
  if (!requireAuth()) return;
  const actor = user.id;
  try {
    const data = await growthRpc('deal_context', { deal_id: id });
    if (user?.id !== actor) return;
    for (const [list, item] of [
      [requests, data.request],
      [offers, data.offer],
      [deals, data.deal]
    ]) {
      const i = list.findIndex(x => x.id === item.id);
      if (i >= 0) list[i] = item;
      else list.push(item);
    }
    openDealFlow(id);
  } catch (e) {
    if (user?.id === actor) toast(workspaceError(e));
  }
}
function openDealProtection(id) {
  return growthView(
    'Спор по сделке',
    () => growthRpc('protection_get', { deal_id: id }),
    s => {
      const c = s.case;
      return `<p class="notice small">ГИММИ не хранит и не возвращает деньги. Здесь собираются доказательства и подаётся претензия: модератор оценит их и примет меры на площадке.</p>${c ? `<article class="card"><b>${c.status === 'open' ? 'Претензия открыта' : 'Претензия рассмотрена'}</b><p class="qa-text">${esc(c.reason)}</p>${c.resolution ? `<h3>Решение</h3><p class="qa-text">${esc(c.resolution)}</p><p class="small muted">${esc({ agreement: 'Стороны договорились', buyer: 'Позиция покупателя', seller: 'Позиция продавца', no_agreement: 'Соглашение не достигнуто' }[c.decision] || '')}</p>` : `<p class="small muted" data-case-note>${s.deal_status === 'selected' ? 'До рассмотрения нельзя завершить или отменить сделку.' : 'Модератор рассмотрит материалы обеих сторон.'}</p>`}</article>` : ''}<h3>Доказательства передачи / выполнения</h3>${s.evidence.map(e => `<article class="card"><span class="small muted">${e.role === 'buyer' ? 'Покупатель' : 'Продавец'} · ${gimmiCore.when(e.created_at)}</span><p class="qa-text">${esc(e.note)}</p>${e.path ? `<button class="btn ghost" data-on-click="openEvidenceFile('${e.path}',this)">Открыть приложение</button>` : ''}</article>`).join('') || '<p class="empty">Доказательств пока нет</p>'}${s.can_submit ? `<form data-on-submit="addDealEvidence(event,'${id}')">${growthField('Что подтверждает передачу или выполнение', 'note', 'textarea', 'minlength="10" maxlength="1500" required')}${growthField('Фото или PDF, до 5 МБ', 'file', 'file', 'accept="image/jpeg,image/png,image/webp,application/pdf"')}<p class="small muted">Материалы видны только участникам и модератору. Загруженная запись сохраняется в истории.</p>${growthAlert()}<button class="btn block" type="submit">Добавить доказательство</button></form>` : ''}${s.claim?.why && !s.can_submit ? `<p class="notice small">${esc(s.claim.why)}.</p>` : ''}${!c && s.can_submit ? `<h3>Открыть претензию</h3><form data-on-submit="growthSubmit(event,'case_open',f=>({deal_id:'${id}',reason:f.get('reason')}),()=>openDealProtection('${id}'))">${growthField('Опиши проблему и желаемое решение', 'reason', 'textarea', 'minlength="10" maxlength="2000" required')}${growthAlert()}<button class="btn warn block" type="submit">Передать на разбор</button></form>` : ''}${c ? `<h3>Обсуждение претензии</h3>${s.messages.map(m => `<article class="card"><b>${{ buyer: 'Покупатель', seller: 'Продавец', moderator: 'Модератор' }[m.role]}</b><p class="qa-text">${esc(m.body)}</p></article>`).join('')}${c.status === 'open' ? `<form data-on-submit="growthSubmit(event,'case_message',f=>({case_id:'${c.id}',body:f.get('body')}),()=>openDealProtection('${id}'))">${growthField('Сообщение участникам и модератору', 'body', 'textarea', 'minlength="2" maxlength="2000" required')}${growthAlert()}<button class="btn block" type="submit">Отправить в претензию</button></form>${s.is_admin ? `<h3>Решение модератора</h3><form data-on-submit="growthSubmit(event,'case_resolve',f=>({case_id:'${c.id}',decision:f.get('decision'),body:f.get('body')}),()=>openDealProtection('${id}'))"><select class="field" name="decision"><option value="agreement">Стороны договорились</option><option value="buyer">Позиция покупателя</option><option value="seller">Позиция продавца</option><option value="no_agreement">Соглашение не достигнуто</option></select>${growthField('Обоснование решения', 'body', 'textarea', 'minlength="20" maxlength="2000" required')}${growthAlert()}<button class="btn block" type="submit">Зафиксировать решение</button></form>` : ''}` : ''}` : ''}<button class="btn ghost block" data-on-click="openArchivedDeal('${id}')">Вернуться к сделке</button>`;
    }
  ).then(v => {
    // Новый аудит, п. 578: «Отозвать спор» и «Мы договорились» — файл по требованию.
    if (v?.data.case)
      gimmiCore
        .lazy('case-close-v164.js', () => window.gimmiCaseCloseV164)
        .then(f => f(v, id))
        .catch(e => gimmiCore.report('case-close', 'case-close-v164', e));
    return v;
  });
}
async function addDealEvidence(event, id) {
  return workspaceAction(event, async (actor, form) => {
    const f = new FormData(form),
      file = form.elements.file.files[0];
    let path = null,
      registered = false;
    try {
      /* п. 562: снимок уходит без места съёмки и данных телефона, тип — по содержимому (files-v164.js) */
      if (file) path = (await (await gimmiCore.lazy('files-v164.js', () => window.gimmiFiles)).send('hochu-deal-evidence-v26', id + '/' + actor + '/', file)).path;
      if (user?.id !== actor) throw Error('Аккаунт изменился');
      await growthRpc('evidence_add', { deal_id: id, note: f.get('note'), path });
      registered = true;
      if (user?.id === actor && form.isConnected) openDealProtection(id);
    } finally {
      if (path && !registered) await db.storage.from('hochu-deal-evidence-v26').remove([path]);
    }
  });
}
async function openEvidenceFile(path, button) {
  return workspaceBusy(button, async actor => {
    const { data, error } = await db.storage.from('hochu-deal-evidence-v26').createSignedUrl(path, 300);
    if (error) throw error;
    if (user?.id === actor && button.isConnected)
      modal({ title: 'Приложение к сделке', body: growthExternal(data.signedUrl, 'Открыть файл на 5 минут') });
  });
}
let growthCaseStatus = 'open';
function openCaseQueue(offset = 0) {
  return growthView(
    'Претензии по сделкам',
    () => growthRpc('case_queue', { status: growthCaseStatus, offset }),
    s =>
      `<select class="field" data-action-change="case-status"><option value="open" ${growthCaseStatus === 'open' ? 'selected' : ''}>Открытые</option><option value="resolved" ${growthCaseStatus === 'resolved' ? 'selected' : ''}>Рассмотренные</option></select>${s.items.map(c => `<article class="card"><b>${esc(c.title)}</b><p class="qa-text">${esc(c.reason)}</p><button class="btn ghost block" data-on-click="openDealProtection('${c.deal_id}')">Материалы и разбор</button></article>`).join('') || '<p class="empty">Претензий нет</p>'}${growthPager(offset, s.total, 'openCaseQueue')}`
  ).then(v => v?.data.price_gaps?.length && gimmiCore.lazy('deal-rules-v164.js', () => window.gimmiDealRules).then(r => r.gaps(v)));
}
function openBuyerReputation(id) {
  if (user) enterViewV50('buyer-history:' + id, () => openBuyerReputation(id));
  return growthView(
    'Репутация покупателя',
    () => growthRpc('buyer_reputation', { buyer_id: id }),
    s =>
      `${roles153(id, false)}${textActionV50('Открыть профиль покупателя', "openUserPage('" + id + "')", '👤')}<p class="small muted">История завершённых сделок и отзывы.</p>${informationV51('Что видно другим', '<p class="small muted">Только агрегированные показатели. Адреса, телефоны и список покупок не публикуются.</p>')}<div class="workspace-grid">${[
        ['Завершено сделок', s.completed],
        ['Отменено покупателем', s.cancelled_by_buyer],
        ['Подтверждений актуальности', s.confirmed_requests],
        ['Оценка продавцов', s.rating ?? 'Нет отзывов']
      ]
        .map(
          ([label, value]) =>
            `<article class="card"><b>${esc(String(value))}</b><p class="small muted">${esc(label)}</p></article>`
        )
        .join(
          ''
        )}</div><p class="small muted">Актуальность подтверждает сам покупатель.</p><h3>Отзывы продавцов (${Number(s.review_count)})</h3>${s.reviews.map(r => `<article class="card"><b>${'★'.repeat(r.rating)}</b><p class="qa-text">${esc(r.comment || 'Без комментария')}</p></article>`).join('') || '<p class="empty">Отзывов пока нет</p>'}`
  );
}
/* Новый аудит, п. 492: отзыв о покупателе. Звёзды без готовой оценки, сверху — кто и за что, готовые метки.
   Какие отзывы о покупателях уже оставлены, сервер продавцу не сообщает: помним на этом устройстве, а на другом
   устройстве повторная отправка честно отвечает «Отзыв уже оставлен» и тоже запоминается (оценка тогда неизвестна). */
const BUYER_TAGS_V164 = ['Быстро отвечает', 'Без опозданий', 'Всё как договорились'];
const buyerReviewKeyV164 = () => `gimmi-buyer-reviews-v164:${user?.id}`;
function buyerReviewDoneV164(deal, rating) {
  const all = gimmiCore.drafts.read(buyerReviewKeyV164()) || {};
  if (rating !== undefined) gimmiCore.drafts.write(buyerReviewKeyV164(), { ...all, [deal]: rating });
  return all[deal];
}
/* Кнопка в сделке или, если отзыв уже есть, — оценка вместо неё. */
function buyerReviewV164(deal) {
  const done = buyerReviewDoneV164(deal);
  if (done === undefined)
    return `<button type="button" class="btn ghost block" data-action="deal-review-buyer" data-deal="${esc(deal)}">Оставить отзыв покупателю</button>`;
  return `<p class="notice small" data-buyer-review-done>${done ? `Ты поставил покупателю ${Number(done)} ★` : 'Отзыв покупателю уже оставлен'}</p>`;
}
function openBuyerReview(deal) {
  if (!requireAuth()) return;
  modal({
    title: 'Отзыв о покупателе',
    body: `<form data-workspace-private data-review-v158 data-action-submit="buyer-review" data-deal="${esc(deal)}">${window.gimmiDealScreen?.head(deal) || ''}
      <fieldset class="fieldset review-stars-v158"><legend class="fieldlabel">Оценка покупателю — от 1 до 5 звёзд</legend><div class="stars-v158">${[1, 2, 3, 4, 5]
        .map(n => `<label><input type="radio" name="rating" value="${n}" required><span aria-hidden="true">★</span><span class="sr-only">${n} из 5</span></label>`)
        .join('')}</div></fieldset>
      <div class="g-deal-tags" role="group" aria-label="Готовые слова для отзыва">${BUYER_TAGS_V164.map(t => `<button type="button" class="chip" aria-pressed="false" data-action="buyer-review-tag">${t}</button>`).join('')}</div>
      <label class="fieldset"><span class="fieldlabel">Пара слов (по желанию)</span><textarea class="field" name="comment" maxlength="400" placeholder="Как прошла сделка?"></textarea></label>
      <p class="small muted">Отзыв увидят все. Телефон и адрес не пиши.</p>
      <p class="qa-error" role="alert"></p><button class="btn block" type="submit" disabled>Опубликовать отзыв</button></form>`
  });
}
gimmiCore.actions.on('buyer-review-tag', el => el.setAttribute('aria-pressed', String(el.getAttribute('aria-pressed') !== 'true')));
gimmiCore.actions.on('buyer-review', (form, event) =>
  workspaceAction({ currentTarget: form, preventDefault: () => event.preventDefault() }, async actor => {
    const f = new FormData(form),
      deal = form.dataset.deal,
      rating = Number(f.get('rating'));
    if (!rating) return;
    const tags = [...form.querySelectorAll('[data-action="buyer-review-tag"][aria-pressed=true]')].map(t => t.textContent);
    const comment = [...tags, String(f.get('comment') || '').trim()].filter(Boolean).join('. ');
    try {
      await growthRpc('buyer_review', gimmiCore.once(form, { deal_id: deal, rating, comment }));
    } catch (e) {
      if (e?.code !== '23505' && !/уже есть/.test(e?.message || '')) throw e;
      if (user?.id !== actor) return;
      buyerReviewDoneV164(deal, 0);
      toast('Отзыв уже оставлен');
      if (form.isConnected) openArchivedDeal(deal);
      return;
    }
    if (user?.id !== actor) return;
    buyerReviewDoneV164(deal, rating);
    toast('Спасибо за отзыв!');
    if (form.isConnected) openArchivedDeal(deal);
  })
);
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
gimmiCore.actions.on('case-status', el => { growthCaseStatus = el.value; openCaseQueue(); });
