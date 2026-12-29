// ГИММИ 158 (AUDIT-035): жалоба из переписки — на собеседника в чате или на конкретное сообщение.
// Форма открывается прямо в чате (переписка не закрывается). Текст сообщения для модератора снимает сервер.
(() => {
  const REASONS = [
    ['prepay', 'Просит предоплату'],
    ['offsite', 'Уводит с площадки'],
    ['fraud', 'Мошенничество'],
    ['abuse', 'Оскорбления'],
    ['spam', 'Спам'],
    ['other', 'Другое']
  ];
  const TYPES = { offer: 'offer', direct: 'direct', 'offer-message': 'message', 'direct-message': 'direct_message' };

  function open(kind, id, anchor) {
    const type = TYPES[kind];
    if (!type || !/^[0-9a-f-]{36}$/i.test(id || '') || !requireAuth()) return;
    document.querySelector('[data-report-v158]')?.remove();
    const box = document.createElement('form');
    box.className = 'report-v158'; box.dataset.reportV158 = ''; box.dataset.type = type; box.dataset.id = id;
    const single = type === 'message' || type === 'direct_message';
    box.innerHTML = gimmiCore.html`<strong>${single ? 'Пожаловаться на сообщение' : 'Пожаловаться на собеседника'}</strong>
      <p class="small muted">Модератор увидит ${single ? 'это сообщение' : 'последние сообщения собеседника'} и причину. Ложные жалобы запрещены.</p>
      <div class="report-reasons-v158" role="radiogroup" aria-label="Причина">${REASONS.map(([value, label], i) => gimmiCore.html`<label class="chip"><input type="radio" name="reason" value="${value}" ${i === 0 ? 'checked' : ''}> ${label}</label>`)}</div>
      <textarea class="field" name="details" rows="2" maxlength="1000" placeholder="Что случилось — по желанию"></textarea>
      <div class="report-acts-v158"><button type="submit" class="btn warn">Отправить жалобу</button><button type="button" class="btn ghost" data-action="report-cancel-v158">Отмена</button></div>
      <p class="small" data-report-status aria-live="polite"></p>`;
    const bubble = anchor?.closest('[data-chat-message-v37]');
    if (bubble) bubble.after(box);
    else {
      anchor?.closest('details')?.removeAttribute('open');
      const host = document.getElementById('modal'), scroll = host?.querySelector('.chat-scroll');
      if (scroll) scroll.before(box); else host?.prepend(box);
    }
    box.addEventListener('submit', submit);
    box.querySelector('input[name=reason]')?.focus();
    void mine(type, id, box).catch(e => gimmiCore.report('report-mine', 'reports-v158', e));
  }

  /* Аудит 116, п. 706: открытая жалоба на это же уже есть — вместо второй предлагаем дополнить её. Напечатанное не теряется.
     Прежняя рассмотрена — форма обычная: о новом случае жалуются заново. true — форма заменена. */
  async function mine(type, id, form) {
    const actor = user?.id;
    const { data, error } = await db.from('hochu_reports').select('id,created_at').eq('reporter_id', actor).eq('target_type', type).eq('target_id', id).eq('status', 'new').limit(1);
    if (error) throw error;
    if (!data[0] || user?.id !== actor || !form?.isConnected) return false;
    const chat = 'reportV158' in form.dataset, said = form.elements.details?.value || '', next = form.cloneNode(false);
    next.removeAttribute('data-on-submit');
    next.dataset.reportMore = data[0].id;
    next.innerHTML = gimmiCore.html`<p><strong>Твоя жалоба от ${gimmiCore.day(data[0].created_at, true)} ждёт проверки</strong></p>
      <p class="small muted">Случилось что-то ещё — дополни её: модератор увидит всё вместе.</p>
      <div class="fieldset"><label class="fieldlabel" for="reportMoreText">Что случилось</label><textarea class="field" id="reportMoreText" name="details" rows="3" maxlength="1000" required minlength="3">${said}</textarea></div>
      <div class="fieldset"><label class="fieldlabel" for="reportMoreWhy">Причина</label><select class="field" id="reportMoreWhy" name="reason"><option value="">Прежняя</option>${[...REASONS, ...(chat ? [] : [['prohibited', 'Запрещённый товар'], ['underage', 'Нет 18 лет']])].map(([value, label]) => gimmiCore.html`<option value="${value}">${label}</option>`)}</select></div>
      <div class="report-acts-v158"><button type="submit" class="btn warn">Дополнить жалобу</button>${chat ? gimmiCore.html`<button type="button" class="btn ghost" data-action="report-cancel-v158">Отмена</button>` : ''}</div>
      <p class="small" data-report-status role="status"></p>`;
    next.addEventListener('submit', more);
    form.replaceWith(next);
    return true;
  }
  async function more(event) {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('[type=submit]'), status = form.querySelector('[data-report-status]');
    if (!user || button.disabled) return;
    button.disabled = true;
    status.textContent = 'Отправляем…';
    try {
      const { error } = await db.rpc('gimmi_report_more', { p_report: form.dataset.reportMore, p_details: form.elements.details.value.trim(), p_reason: form.elements.reason.value || null });
      if (error) throw error;
      if (form.isConnected) form.innerHTML = gimmiCore.html`<p role="status"><strong>Жалоба дополнена.</strong> Модератор увидит всё вместе.</p>`;
    } catch (e) {
      if (!form.isConnected) return;
      button.disabled = false;
      status.textContent = e.code === 'PGRST202' ? 'Дополнить пока нельзя. Модератор проверит жалобу такой, какая она есть.' : gimmiCore.humanError(e);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget, button = form.querySelector('[type=submit]'), status = form.querySelector('[data-report-status]');
    if (!user || button.disabled) return;
    const actor = user.id;
    button.disabled = true; status.textContent = 'Отправляем…';
    try {
      const { data, error } = await db.from('hochu_reports').insert({
        reporter_id: actor,
        target_type: form.dataset.type,
        target_id: form.dataset.id,
        reason: form.elements.reason.value,
        details: form.elements.details.value.trim()
      }).select('reported_user_id').single();
      if (user?.id !== actor || !form.isConnected) return;
      if (error) {
        status.textContent = error.code === '23505' ? 'Жалоба на это уже отправлена' : gimmiCore.humanError(error.message || 'Не удалось отправить жалобу');
        button.disabled = false;
        /* Новый аудит, п. 473: вместо отказа — что с прежней жалобой и когда она отправлена. */
        if (error.code === '23505' && !(await mine(form.dataset.type, form.dataset.id, form))) {
          const [go, old] = await Promise.all([
            gimmiCore.lazy('notice-go-v164.js', () => window.gimmiNoticeGo),
            db.from('hochu_reports').select('status,created_at,reviewed_at').eq('reporter_id', actor).eq('target_type', form.dataset.type).eq('target_id', form.dataset.id).maybeSingle()
          ]);
          if (old.data && form.isConnected) status.textContent = go.reportState(old.data);
        }
        return;
      }
      const other = data?.reported_user_id;
      const blocked = other && typeof workspaceBlocks !== 'undefined' && workspaceBlocks.has(other);
      form.innerHTML = gimmiCore.html`<strong>Жалоба отправлена модератору</strong>
        <p class="small muted">${other && !blocked ? 'Если не хочешь больше получать сообщения от этого человека — заблокируй его. История переписки сохранится.' : 'Спасибо, что помогаешь сделать ГИММИ безопаснее.'}</p>
        <div class="report-acts-v158">${other && !blocked ? gimmiCore.html`<button type="button" class="btn warn" data-action="report-block-v158" data-user="${other}">Заблокировать</button>` : ''}<button type="button" class="btn ghost" data-action="report-cancel-v158">Готово</button></div>`;
    } catch (e) {
      gimmiCore.report('report-submit', 'reports-v158', e);
      if (form.isConnected) { status.textContent = 'Не удалось отправить жалобу. Проверь связь и попробуй ещё раз'; button.disabled = false; }
    }
  }

  async function block(el) {
    const id = el.dataset.user; if (!id || !user || el.disabled) return;
    const actor = user.id; el.disabled = true;
    try {
      await workspaceRpc('block_set', { user_id: id, blocked: true });
      if (user?.id !== actor) return;
      workspaceBlocks.add(id);
      for (const b of document.querySelectorAll('[data-contact-user]')) if (b.dataset.contactUser === id) b.textContent = 'Разблокировать пользователя';
      el.closest('[data-report-v158]')?.remove();
      toast('Пользователь заблокирован');
      void gimmiCore.hooks.run('user:blocked', { id });
    } catch (e) {
      gimmiCore.report('report-block', 'reports-v158', e);
      el.disabled = false; toast(typeof workspaceError === 'function' ? workspaceError(e) : 'Не удалось заблокировать');
    }
  }

  window.gimmiReportsV158 = { open, block, mine };
})();
