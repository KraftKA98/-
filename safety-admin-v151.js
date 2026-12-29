/* ГИММИ 151 · безопасность: раздел панели модерации «Безопасность» (CL-045, CL-048).
   Загружается из safety-v151.js только когда открыта панель модерации. Встраивается обёртками в admin-tools-v138.js
   (как photo-auth-v147.js), сам файл админки не меняется. Все права проверяет сервер (gimmi_safety_admin_v151):
   очередь, решения и включение правил — модератор; изменение выражений правил — только владелец площадки. */
(() => {
  'use strict';
  if (window.gimmiSafetyAdminV151) return;
  /* Аудит 119, п. 846: из уведомления — сразу в нужный список. */
  window.gimmiSafetyAdminV151 = {
    show(view) {
      st.view = view;
      st.rows = null;
      st.look = true; // над списком — входящие модерации: доводим до него, когда он загрузится
      adminSwitchSection('safety');
    }
  };
  const h = v =>
    String(v ?? '').replace(
      /[&<>"']/g,
      c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
    );
  const isAdm = () => {
    try {
      return typeof isAdmin !== 'undefined' && !!isAdmin;
    } catch {
      return false;
    }
  };
  const say = t => {
    if (typeof toast === 'function') toast(t);
  };
  const when = v =>
    v
      ? new Date(v).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
      : '';
  async function rpc(action, data = {}) {
    const { data: out, error } = await db.rpc('gimmi_safety_admin_v151', { p_action: action, p_data: data });
    if (error) throw error;
    return out;
  }
  const VIEWS = [
    ['listings', 'Публикации'],
    ['appeals', 'Обжалования'],
    ['senders', 'Отправители'],
    ['chat', 'Чаты'],
    ['history', 'История'],
    ['rules', 'Правила'],
    ['stats', 'Точность']
  ];
  const st = {
    view: 'listings',
    summary: null,
    rows: null,
    rules: null,
    canEdit: false,
    busy: false,
    error: '',
    level: '',
    decided: false,
    test: null
  };

  function host() {
    const el = document.getElementById('adminContent');
    if (!el) return null;
    let box = document.getElementById('adminSafetyV151');
    if (!box) {
      box = document.createElement('section');
      box.id = 'adminSafetyV151';
      box.className = 'sa-v151';
      box.setAttribute('aria-label', 'Безопасность: запрещённое и мошенничество');
      el.append(box);
    }
    return box;
  }
  const count = id => {
    const s = st.summary;
    if (!s) return '';
    const n =
      id === 'listings'
        ? s.listings
        : id === 'appeals'
          ? s.appeals
          : id === 'senders'
            ? s.senders
            : id === 'chat'
              ? s.chat
              : 0;
    return n ? `<b aria-label="${n} в очереди">${n}</b>` : '';
  };
  function tabs() {
    return `<div class="sa-tabs-v151" role="tablist" aria-label="Разделы безопасности">${VIEWS.map(([id, label]) => `<button type="button" role="tab" aria-selected="${st.view === id}" class="btn ${st.view === id ? '' : 'ghost'}" data-sa-view-v151="${id}">${label}${count(id)}</button>`).join('')}</div>`;
  }
  const chips = (list, tone) =>
    (list || []).length
      ? `<div class="sa-chips-v151">${list.map(t => `<span class="chip" ${tone ? `data-tone="${tone}"` : ''}>${h(t)}</span>`).join('')}</div>`
      : '';
  const STATUS = {
    pending: 'ждёт проверки',
    appealed: 'обжалование',
    approved: 'одобрено',
    rejected: 'отклонено',
    new: 'новое',
    review: 'на рассмотрении',
    confirmed: 'подтверждено',
    false_positive: 'ложное срабатывание'
  };
  /* Аудит 116, п. 707: запрещённые товары отмечаются и в открытых текстах. */
  const SOURCE = { direct: 'Личный чат', offer: 'Чат по предложению', question: 'Открытый вопрос', answer: 'Открытый ответ', comment: 'Комментарий', post: 'Запись сообщества', storefront: 'Витрина магазина' };
  const KIND = { request: 'Желание', offer: 'Предложение', sender: 'Отправитель' };

  /* Новый аудит, п. 673: автор исправил отклонённое желание — прошлое решение, что отклонили и что прислали. */
  function fixedView(x) {
    const f = x.fixed,
      rest = [
        Number(f.budget_was) !== Number(f.budget_now) && `бюджет: было ${money(f.budget_was)}, стало ${money(f.budget_now)}`,
        f.photos_added && `фото добавлено: ${f.photos_added}`,
        f.photos_removed && `фото убрано: ${f.photos_removed}`
      ].filter(Boolean);
    return `<p class="notice small" data-sa-fixed>Автор исправил отклонённое желание${f.times > 1 ? ` — попытка ${h(f.times)}` : ''}. Оно скрыто до твоего решения.</p><p class="small"><b>Прошлое решение${f.decided_at ? ', ' + h(when(f.decided_at)) : ''}:</b> ${h(x.reason || 'без пояснения')}</p><p class="small"><b>Было (отклонено):</b></p><p class="sa-frag-v151" data-sa-was>${h(f.was)}</p><p class="small"><b>Стало:</b></p><p class="sa-frag-v151" data-sa-now>${h(f.now)}</p>${rest.length ? `<p class="small">Ещё изменилось: ${h(rest.join('; '))}</p>` : ''}`;
  }
  function queueItem(x) {
    const hits = (x.hits || []).filter(Boolean),
      sender = x.kind === 'sender',
      open = x.status === 'pending' || x.status === 'appealed';
    return `<article class="sa-item-v151" data-sa-item-v151="${h(x.id)}">
<h3>${h(KIND[x.kind] || x.kind)}: ${h(x.title || '')}</h3>
<p class="sa-meta-v151">${h(x.user_name)} · ${h(when(x.created_at))} · ${h(STATUS[x.status] || x.status)}${x.appeal_count ? ` · обжалований: ${h(x.appeal_count)}` : ''}</p>
${x.fixed ? fixedView(x) : ''}${
  x.fixed
    ? ''
    : x.repeat
    ? `<p class="notice small" data-sa-repeat>${x.visible ? 'Мелкая правка одобренного текста: публикация видна, пока ты не решишь.' : 'Автор заменил одобренный текст: публикация скрыта до твоего решения.'}</p><p class="small"><b>Было (одобрено):</b></p><p class="sa-frag-v151" data-sa-was>${h(x.was)}</p><p class="small"><b>Стало:</b></p><p class="sa-frag-v151" data-sa-now>${h(x.now)}</p>`
    : x.excerpt
      ? `<p class="sa-frag-v151">${h(x.excerpt)}</p>`
      : ''
}
<p class="small"><b>Причины срабатывания:</b></p>${chips(x.rule_titles)}
${
  hits.length
    ? hits
        .slice(0, 4)
        .map(f => `<p class="sa-frag-v151">«${h(f.fragment || '')}» — ${h(f.title || f.code || '')}</p>`)
        .join('')
    : ''
}
${x.appeal_text ? `<p><b>Обжалование:</b> ${h(x.appeal_text)}</p>` : ''}${x.reason && !x.fixed ? `<p><b>Причина решения:</b> ${h(x.reason)}</p>` : ''}
${
  open && x.own
    ? `<p class="notice small" data-sa-own>${h(x.own)}</p>`
    : open
    ? `<label class="fieldlabel" for="sar-${h(x.id)}">Причина отклонения (её увидит автор)</label><textarea id="sar-${h(x.id)}" class="field sa-reason-v151" maxlength="500" placeholder="Например: оружие запрещено правилами, раздел 7"></textarea>
<div class="sa-actions-v151"><button type="button" class="btn" data-sa-decide-v151="approve" data-id="${h(x.id)}">${sender ? 'Ложная тревога' : x.visible ? 'Всё в порядке' : 'Одобрить и опубликовать'}</button><button type="button" class="btn warn" data-sa-decide-v151="reject" data-id="${h(x.id)}">${sender ? 'Подтвердить нарушение' : 'Отклонить'}</button>${!sender && x.kind === 'request' && typeof adminViewRequest === 'function' ? `<button type="button" class="btn ghost" data-sa-open-v151="${h(x.target_id)}">Открыть желание</button>` : ''}</div>`
    : ''
}
</article>`;
  }
  function chatItem(x) {
    const open = x.status === 'new' || x.status === 'review';
    return `<article class="sa-item-v151" data-sa-event-v151="${h(x.id)}">
<h3>${h(x.rule_title)}</h3>
<div class="sa-chips-v151"><span class="chip" data-tone="${x.level === 'high' ? 'high' : 'medium'}">${x.level === 'high' ? 'Высокий риск' : 'Средний риск'}</span><span class="chip">${h(STATUS[x.status] || x.status)}</span><span class="chip">приоритет ${h(x.priority)}</span>${x.recipient_ok ? '<span class="chip">получатель: «не мошенничество»</span>' : ''}</div>
<p class="sa-meta-v151">${h(SOURCE[x.source] || x.source)} · отправитель ${h(x.sender_name)} · высокий риск за 7 дней: ${h(x.sender_high_7d)} · ${h(when(x.created_at))}</p>
<p class="sa-frag-v151">${h(x.fragment)}</p>${x.dispute_text ? `<p><b>Отправитель оспорил:</b> ${h(x.dispute_text)}</p>` : ''}
${open && x.own ? `<p class="notice small" data-sa-own>${h(x.own)}</p>` : open ? `<div class="sa-actions-v151"><button type="button" class="btn warn" data-sa-event-act-v151="confirmed" data-id="${h(x.id)}">Подтвердить</button><button type="button" class="btn" data-sa-event-act-v151="false_positive" data-id="${h(x.id)}">Ложное срабатывание</button></div>` : ''}
</article>`;
  }
  const ACTION = {
    approve: 'одобрено',
    reject: 'отклонено',
    appeal_approve: 'обжалование: одобрено',
    appeal_reject: 'обжалование: отказ',
    appeal: 'подано обжалование',
    resubmit: 'автор исправил и отправил снова',
    chat_confirmed: 'чат: подтверждено',
    chat_false_positive: 'чат: ложное срабатывание',
    recipient_not_fraud: 'получатель: не мошенничество',
    sender_dispute: 'отправитель оспорил',
    rule_on: 'правило включено',
    rule_off: 'правило выключено',
    rule_save: 'правило изменено',
    auto_hold: 'задержано проверкой',
    sender_review: 'отправитель в очереди'
  };
  function historyView(rows) {
    if (!rows.length) return '<p class="sa-empty-v151">Решений пока нет</p>';
    return `<div class="sa-table-wrap-v151"><table class="sa-table-v151"><thead><tr><th scope="col">Когда</th><th scope="col">Кто</th><th scope="col">Действие</th><th scope="col">Правила</th><th scope="col">Комментарий</th></tr></thead><tbody>${rows.map(d => `<tr><td>${h(when(d.created_at))}</td><td>${h(d.actor_name)}</td><td>${h(ACTION[d.action] || d.action)}${d.target_kind ? ` · ${h(KIND[d.target_kind] || d.target_kind)}` : ''}</td><td>${h((d.rules || []).join(', '))}</td><td>${h(d.note || '')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function rulesView() {
    const rows = st.rules || [];
    const edit = st.canEdit
      ? `<details class="sa-item-v151"><summary><b>Добавить или изменить правило</b> (только владелец площадки)</summary>
<form class="sa-form-v151" data-sa-rule-form-v151>
<p class="sa-note-v151">Выражение проверяется на нормализованном тексте: строчные буквы, «ё» → «е», латинские двойники → кириллица, буквы через пробел склеены. Без \\b, \\w, \\m, \\y — границу слова пиши как (?:^|[^а-яa-z0-9]). Правило не сохранится, если задевает контрольные безопасные фразы.</p>
<label class="fieldlabel">Код<input class="field" name="code" required pattern="[a-z0-9_]{3,40}" placeholder="goods_example"></label>
<label class="fieldlabel">Где<select class="field" name="scope"><option value="listing">Желания и предложения</option><option value="chat">Переписка</option></select></label>
<label class="fieldlabel">Строгость<select class="field" name="severity"><option value="review">На проверку (listing)</option><option value="block">Отклонять (listing)</option><option value="medium">Предупреждение (chat)</option><option value="high">Высокий риск (chat)</option></select></label>
<label class="fieldlabel">Раздел правил (якорь prohibited.html)<input class="field" name="section" placeholder="weapons"></label>
<label class="fieldlabel">Название<input class="field" name="title" required maxlength="120"></label>
<label class="fieldlabel">Сообщение пользователю<textarea class="field" name="message" required maxlength="500" rows="2"></textarea></label>
<label class="fieldlabel">Что делать (для переписки)<textarea class="field" name="advice" maxlength="500" rows="2"></textarea></label>
<label class="fieldlabel">Выражение<textarea class="field" name="pattern" required rows="2" spellcheck="false"></textarea></label>
<label class="fieldlabel">Исключения (выражение)<textarea class="field" name="allow_pattern" rows="2" spellcheck="false"></textarea></label>
<button type="submit" class="btn">Сохранить правило</button><p class="small" role="alert"></p></form></details>`
      : '<p class="sa-note-v151">Модератор может включать и выключать правила (например, при всплеске ложных срабатываний) — это обратимо и записывается в историю. Менять выражения может только владелец площадки: неудачное выражение отклонит публикации всех.</p>';
    const test = `<form class="sa-item-v151 sa-form-v151" data-sa-test-v151><label class="fieldlabel" for="saTestV151">Проверить текст правилами (никуда не сохраняется)</label><textarea id="saTestV151" class="field" name="text" rows="2" maxlength="2000"></textarea>
<div class="sa-actions-v151"><select class="field" name="scope" aria-label="Набор правил"><option value="listing">Желания и предложения</option><option value="chat">Переписка</option></select><button type="submit" class="btn ghost">Проверить</button></div>
${st.test ? (st.test.length ? st.test.map(x => `<p class="sa-frag-v151"><b>${h(x.title)}</b> (${h(x.severity)}): «${h(x.fragment)}»</p>`).join('') : '<p class="small">Совпадений нет</p>') : ''}</form>`;
    const list = rows
      .map(
        r => `<article class="sa-item-v151 sa-rule-v151"><div><h3>${h(r.title)}</h3><p class="sa-meta-v151">${h(r.code)} · ${r.scope === 'chat' ? 'переписка' : 'публикации'} · ${h({ block: 'отклонять', review: 'на проверку', high: 'высокий риск', medium: 'предупреждение' }[r.severity] || r.severity)}${r.section ? ' · раздел ' + h(r.section) : ''}</p><p class="small">${h(r.message)}</p><code>${h(r.pattern)}</code></div>
<label class="sa-switch-v151"><input type="checkbox" data-sa-toggle-v151="${h(r.code)}" ${r.enabled ? 'checked' : ''} aria-label="Правило «${h(r.title)}» включено">${r.enabled ? 'Вкл.' : 'Выкл.'}</label></article>`
      )
      .join('');
    return edit + test + list;
  }
  function statsView() {
    const rows = (st.rules || []).filter(r => r.hits || r.confirmed || r.false_positive || r.not_fraud);
    if (!rows.length)
      return '<p class="sa-empty-v151">Срабатываний пока нет. Точность появится после первых решений модераторов.</p>';
    rows.sort((a, b) => b.hits - a.hits);
    return `<p class="sa-note-v151">Точность = подтверждено / (подтверждено + ложные). Отметки получателей «не мошенничество» учитываются отдельно. Отклонённые сразу публикации (строгость «отклонять») здесь не считаются: такой текст не сохраняется.</p>
<div class="sa-table-wrap-v151"><table class="sa-table-v151"><thead><tr><th scope="col">Правило</th><th scope="col">Срабатываний</th><th scope="col">Подтверждено</th><th scope="col">Ложных</th><th scope="col">«Не мошенничество»</th><th scope="col">Точность</th></tr></thead><tbody>${rows
      .map(r => {
        const d = r.confirmed + r.false_positive,
          acc = d ? Math.round((100 * r.confirmed) / d) + '%' : '—';
        return `<tr><td>${h(r.title)}<br><span class="sa-meta-v151">${h(r.code)}</span></td><td class="num">${h(r.hits)}</td><td class="num">${h(r.confirmed)}</td><td class="num">${h(r.false_positive)}</td><td class="num">${h(r.not_fraud)}</td><td class="num">${acc}</td></tr>`;
      })
      .join('')}</tbody></table></div>`;
  }
  function render() {
    const box = host();
    if (!box) return;
    if (typeof adminSection === 'undefined' || adminSection !== 'safety') {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    let body = '';
    if (st.error) body = `<p class="notice" role="alert">${h(st.error)}</p>`;
    else if (st.busy && !st.rows && !st.rules) body = '<p class="sa-empty-v151">Загрузка…</p>';
    else if (['listings', 'appeals', 'senders'].includes(st.view))
      body =
        (st.view === 'listings'
          ? '<p class="sa-note-v151">Спорные желания скрыты, спорные предложения не видны покупателю, пока ты не примешь решение. Отклонение оставляет публикацию скрытой и уведомляет автора.</p>'
          : st.view === 'senders'
            ? '<p class="sa-note-v151">Отправители с тремя и более сообщениями высокого риска за 7 дней. Автоматической блокировки нет.</p>'
            : '') +
        ((st.rows || []).length ? st.rows.map(queueItem).join('') : '<p class="sa-empty-v151">Очередь пуста</p>');
    else if (st.view === 'chat')
      body =
        `<div class="sa-filters-v151"><label class="small" for="saLevelV151">Риск</label><select id="saLevelV151" class="field" data-sa-level-v151><option value="">любой</option><option value="high" ${st.level === 'high' ? 'selected' : ''}>высокий</option><option value="medium" ${st.level === 'medium' ? 'selected' : ''}>средний</option></select><label class="sa-switch-v151"><input type="checkbox" data-sa-decided-v151 ${st.decided ? 'checked' : ''}>решённые</label></div>` +
        ((st.rows || []).length
          ? st.rows.map(chatItem).join('')
          : '<p class="sa-empty-v151">Помеченных сообщений нет</p>');
    else if (st.view === 'history') body = historyView(st.rows || []);
    else if (st.view === 'rules') body = rulesView();
    else if (st.view === 'stats') body = statsView();
    box.innerHTML = `<h2>Безопасность: запрещённое и мошенничество</h2>${tabs()}<div data-sa-body-v151 aria-live="polite">${body}</div>`;
    if (st.look && st.rows) {
      st.look = false;
      box.style.scrollMarginTop = '84px'; // шапка сайта
      box.scrollIntoView({ block: 'start' });
    }
  }
  async function load() {
    if (!isAdm()) return;
    st.busy = true;
    st.error = '';
    render();
    try {
      const [summary, data] = await Promise.all([
        rpc('summary'),
        st.view === 'chat'
          ? rpc('queue', { filter: 'chat', level: st.level, status: st.decided ? 'decided' : '' })
          : st.view === 'history'
            ? rpc('history')
            : st.view === 'rules' || st.view === 'stats'
              ? rpc('rules')
              : rpc('queue', { filter: st.view })
      ]);
      st.summary = summary;
      if (st.view === 'rules' || st.view === 'stats') {
        st.rules = data.rules || [];
        st.canEdit = !!data.can_edit;
        st.rows = null;
      } else st.rows = data || [];
    } catch (e) {
      st.error = 'Не удалось загрузить: ' + (e?.message || 'ошибка');
    }
    st.busy = false;
    render();
  }
  async function act(button, fn, okText) {
    button.disabled = true;
    try {
      await fn();
      if (okText) say(okText);
      await load();
    } catch (e) {
      say(e?.message || 'Не удалось выполнить действие');
      if (e?.hint === 'text_changed') return void (await load()); // автор сменил текст — показываем новый
      if (button.isConnected) button.disabled = false;
    }
  }

  document.addEventListener('click', event => {
    const t =
      event.target.closest &&
      event.target.closest('[data-sa-view-v151],[data-sa-decide-v151],[data-sa-event-act-v151],[data-sa-open-v151]');
    if (!t || !t.closest('#adminSafetyV151')) return;
    if (t.dataset.saViewV151) {
      st.view = t.dataset.saViewV151;
      st.rows = null;
      st.test = null;
      void load();
      return;
    }
    if (t.dataset.saOpenV151) {
      adminViewRequest(t.dataset.saOpenV151);
      return;
    }
    if (t.dataset.saDecideV151) {
      const item = t.closest('[data-sa-item-v151]'),
        reason = (item?.querySelector('.sa-reason-v151')?.value || '').trim(),
        decision = t.dataset.saDecideV151;
      if (decision === 'reject' && reason.length < 5) {
        say('Укажи причину отклонения — её увидит автор');
        item?.querySelector('.sa-reason-v151')?.focus();
        return;
      }
      void act(
        t,
        () => rpc('decide', { id: Number(t.dataset.id), decision, reason, seen: (st.rows || []).find(x => String(x.id) === t.dataset.id)?.updated_at }),
        decision === 'approve' ? 'Одобрено' : 'Отклонено, автор получил уведомление'
      );
      return;
    }
    if (t.dataset.saEventActV151)
      void act(
        t,
        () => rpc('event', { id: Number(t.dataset.id), decision: t.dataset.saEventActV151 }),
        'Решение сохранено'
      );
  });
  document.addEventListener('change', event => {
    const t = event.target;
    if (!t.closest || !t.closest('#adminSafetyV151')) return;
    if (t.matches('[data-sa-toggle-v151]')) {
      const code = t.dataset.saToggleV151,
        enabled = t.checked;
      t.disabled = true;
      void act(t, () => rpc('rule_toggle', { code, enabled }), enabled ? 'Правило включено' : 'Правило выключено');
    } else if (t.matches('[data-sa-level-v151]')) {
      st.level = t.value;
      void load();
    } else if (t.matches('[data-sa-decided-v151]')) {
      st.decided = t.checked;
      void load();
    }
  });
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.closest || !form.closest('#adminSafetyV151')) return;
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form)),
      button = form.querySelector('[type=submit]');
    if (form.matches('[data-sa-test-v151]')) {
      button.disabled = true;
      try {
        st.test = (await rpc('test', { text: data.text, scope: data.scope })) || [];
        render();
        const f = document.querySelector('#adminSafetyV151 [data-sa-test-v151]');
        if (f) {
          f.elements.text.value = data.text;
          f.elements.scope.value = data.scope;
        }
      } catch (e) {
        say(e?.message || 'Не удалось проверить');
        button.disabled = false;
      }
    } else if (form.matches('[data-sa-rule-form-v151]')) {
      button.disabled = true;
      const alert = form.querySelector('[role=alert]');
      try {
        await rpc('rule_save', { ...data, enabled: true });
        say('Правило сохранено');
        await load();
      } catch (e) {
        alert.textContent = e?.message || 'Не удалось сохранить';
        button.disabled = false;
      }
    }
  });

  /* Встраивание во вкладки панели модерации. */
  let wrappedAdmin = false;
  const tabButton = () =>
    `<button class="btn ${typeof adminSection !== 'undefined' && adminSection === 'safety' ? '' : 'ghost'}" data-safety-admin-tab-v151 data-on-click="adminSwitchSection('safety')">🚦 Безопасность</button>`;
  function installAdmin() {
    if (
      typeof adminSectionTabs !== 'function' ||
      typeof adminSwitchSection !== 'function' ||
      typeof renderAdminPanel !== 'function'
    )
      return;
    /* Флаг держим в модуле: соседние модули (фото, магазины) тоже оборачивают эти функции, и свойство на внешней обёртке теряется.
       Их собственные флаги переносим на нашу обёртку, чтобы они не оборачивали повторно. */
    if (!wrappedAdmin) {
      wrappedAdmin = true;
      const tabsBase = adminSectionTabs,
        switchBase = adminSwitchSection,
        renderBase = renderAdminPanel;
      adminSectionTabs = Object.assign(
        function () {
          const html = tabsBase.apply(this, arguments),
            at = html.lastIndexOf('</div>');
          return at < 0 ? html + tabButton() : html.slice(0, at) + tabButton() + html.slice(at);
        },
        tabsBase,
        { gimmiV151: true }
      );
      renderAdminPanel = Object.assign(
        function () {
          const result = renderBase.apply(this, arguments);
          render();
          return result;
        },
        renderBase,
        { gimmiV151: true }
      );
      adminSwitchSection = Object.assign(
        function (section) {
          if (section !== 'safety') {
            const r = switchBase.apply(this, arguments);
            render();
            return r;
          }
          if (!isAdm()) return;
          adminSection = 'safety';
          renderAdminPanel();
          void load();
        },
        switchBase,
        { gimmiV151: true }
      );
    }
    const first = document.querySelector('#adminContent button[data-on-click^="adminSwitchSection("]');
    if (first && !first.parentElement.querySelector('[data-safety-admin-tab-v151]'))
      first.parentElement.insertAdjacentHTML('beforeend', tabButton());
  }
  installAdmin();
  new MutationObserver(() => {
    if (
      document
        .getElementById('adminContent')
        ?.querySelector('button[data-on-click^="adminSwitchSection("]:not([data-safety-admin-tab-v151])')
    )
      installAdmin();
  }).observe(document.getElementById('adminContent'), { childList: true, subtree: true });
})();
