/* Гимми v126 — раздел «Идеи для Гимми»: предложения пользователей по развитию площадки.
   Вход — кнопка в профиле. Опубликованные идеи читают все посетители; предложить идею, проголосовать,
   снять голос и пожаловаться может вошедший пользователь. Статус и официальный ответ меняет администрация.
   Права, ограничения частоты, проверку текста и подсчёт голосов выполняет сервер (gimi_ideas_v126);
   здесь только показ и отправка. Идеи и голоса не расходуют лимит желаний. */
(() => {
  'use strict';
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const stampNow = () => (typeof accountStampV29 === 'function' ? accountStampV29() : String(me()));
  const overlayOpen = () => !!document.getElementById('overlay')?.classList.contains('show');
  const STATUS = { new: 'Новое', reviewing: 'Рассматриваем', in_progress: 'В работе', done: 'Готово' };
  const REASONS = [
    ['spam', 'Спам или реклама'],
    ['personal', 'Личные данные'],
    ['abuse', 'Оскорбления'],
    ['other', 'Другое']
  ];
  const REASON = Object.fromEntries(REASONS);
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const RETURN_KEY = 'gimi_ideas_return_v126',
    DRAFT_KEY = 'gimi_idea_draft_v126:',
    PAGE = 10;
  const NO_PROMISE =
    'Число голосов показывает интерес, но не означает обещанного срока: решение о реализации принимает команда ГИММИ.';
  let rules = {
    ideas_per_day: 3,
    votes_per_hour: 60,
    reports_per_day: 5,
    title_min: 5,
    title_max: 120,
    description_min: 20,
    description_max: 2000
  };
  let filters = { q: '', sort: 'new', status: '', scope: 'all', offset: 0 };
  let unavailable = false,
    lastUser = me(),
    seenUser = me(),
    listSeq = 0,
    returnTimer = 0,
    opener = null,
    focusCard = '';

  const missing = error =>
    ['PGRST202', '42883', '3F000'].includes(error?.code) ||
    /Could not find the function|does not exist/i.test(error?.message || '');
  const offline = error =>
    /Failed to fetch|NetworkError|Load failed|network|timeout|fetch/i.test(String(error?.message || ''));
  const gone = error => /Идея недоступна|Идея не найдена/.test(String(error?.message || ''));
  const reason = error => {
    const text = String(error?.message || '');
    if (missing(error)) return 'Раздел идей ещё не подключён на сервере. Попробуй позже.';
    if (offline(error)) return 'Нет связи с сервером. Проверь интернет и повтори — повтор безопасен.';
    return text && /[а-яё]/i.test(text) ? text : 'Не удалось выполнить действие. Повтори попытку.';
  };
  const plural = gimmiCore.pluralWord; // аудит, п. 099: общий помощник ядра
  const votesText = n => `${Number(n) || 0} ${plural(n, 'голос', 'голоса', 'голосов')}`;
  const day = iso => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  const moment = iso => {
    const date = new Date(iso);
    return Number.isNaN(date.getTime())
      ? ''
      : date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  };
  const short = (text, max = 60) => {
    const value = String(text || '')
      .replace(/\s+/g, ' ')
      .trim();
    return value.length > max ? value.slice(0, max - 1).trimEnd() + '…' : value;
  };
  const back = () => (typeof arrowBackV50 === 'function' ? arrowBackV50() : closeModal());
  const view = (key, reopen) => {
    try {
      if (typeof enterViewV50 === 'function') enterViewV50(key, reopen);
    } catch {
      /* без истории переходов */
    }
  };
  const cameFrom = key => {
    try {
      return typeof viewFramesV50 !== 'undefined' && viewFramesV50.at(-1)?.key === key;
    } catch {
      return false;
    }
  };
  const uuid = gimmiCore.uuid;

  /* Смена аккаунта: списки «мои» и служебные не переносятся к другому пользователю. */
  function fresh() {
    const now = me();
    if (now === lastUser) return false;
    lastUser = now;
    listSeq += 1;
    filters = { ...filters, scope: 'all', offset: 0 };
    return true;
  }

  async function rpc(action, data = {}) {
    if (typeof db === 'undefined' || !db) throw new Error('Подключение недоступно. Обнови страницу.');
    let timer;
    const late = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), 20000);
    });
    let answer;
    try {
      answer = await Promise.race([db.rpc('gimi_ideas_v126', { p_action: action, p_data: data }), late]);
    } finally {
      clearTimeout(timer);
    }
    const { data: result, error } = answer || {};
    if (error) {
      if (missing(error)) unavailable = true;
      throw error;
    }
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
    return result;
  }

  /* ---------- Разметка идеи ---------- */
  const statusChip = idea =>
    `<span class="chip idea-status-v126${idea.status === 'done' ? ' green' : ''}" data-status="${safe(idea.status)}">${safe(STATUS[idea.status] || idea.status)}</span>`;
  const flags = idea =>
    (idea.hidden ? '<span class="chip idea-flag-v126">Скрыта модератором</span>' : '') +
    (Number(idea.reports_new) > 0
      ? `<span class="chip idea-flag-v126">Жалобы: ${Number(idea.reports_new)}</span>`
      : '');
  const voteLabel = on => `<span class="idea-vote-text-v126">${on ? 'Снять голос' : 'Поддержать'}</span>`;
  function voteButton(idea) {
    const on = !!idea.voted;
    return `<button type="button" class="btn ghost idea-vote-v126" data-idea-vote="${safe(idea.id)}" data-title="${safe(short(idea.title))}" aria-pressed="${on}" aria-label="${safe((on ? 'Снять голос с идеи «' : 'Поддержать идею «') + short(idea.title) + '»')}">${voteLabel(on)}</button>`;
  }
  const votesMark = idea =>
    `<span class="idea-votes-v126" data-idea-votes="${safe(idea.id)}"><b>${Number(idea.votes) || 0}</b> ${plural(idea.votes, 'голос', 'голоса', 'голосов')}</span>`;
  const byline = idea =>
    `${idea.mine ? 'Твоя идея' : safe(idea.author || 'Пользователь ГИММИ')} · ${safe(day(idea.created_at))}${idea.edited_at ? ' · изменено' : ''}`;
  function cardMarkup(idea, compact = false) {
    return `<article class="card idea-card-v126" data-idea-card-v126="${safe(idea.id)}">
      <div class="idea-chips-v126">${statusChip(idea)}${flags(idea)}</div>
      <h3><button type="button" class="idea-title-v126" data-idea-open="${safe(idea.id)}">${safe(idea.title)}</button></h3>
      ${compact ? '' : `<p class="idea-text-v126">${safe(idea.description)}</p>`}
      ${idea.reply ? '<p class="small idea-replied-v126">Есть ответ администрации</p>' : ''}
      <p class="small muted">${byline(idea)}</p>
      <div class="idea-bar-v126">${votesMark(idea)}${idea.hidden ? '' : voteButton(idea)}${compact ? '' : `<button type="button" class="btn ghost idea-more-v126" data-idea-open="${safe(idea.id)}" aria-label="${safe('Открыть идею «' + short(idea.title) + '»')}">Подробнее</button>`}</div>
      <p class="small idea-note-v126" role="status" data-idea-note="${safe(idea.id)}"></p>
    </article>`;
  }
  function paintVote(id, voted, votes) {
    for (const button of document.querySelectorAll(`#modal [data-idea-vote="${CSS.escape(id)}"]`)) {
      const title = button.dataset.title || '';
      button.setAttribute('aria-pressed', String(!!voted));
      const text = button.querySelector('.idea-vote-text-v126');
      if (text) text.textContent = voted ? 'Снять голос' : 'Поддержать';
      else button.innerHTML = voteLabel(!!voted);
      button.setAttribute('aria-label', (voted ? 'Снять голос с идеи «' : 'Поддержать идею «') + title + '»');
    }
    for (const mark of document.querySelectorAll(`#modal [data-idea-votes="${CSS.escape(id)}"]`))
      mark.innerHTML = `<b>${Number(votes) || 0}</b> ${plural(votes, 'голос', 'голоса', 'голосов')}`;
  }
  function note(id, text, bad = false) {
    const nodes = document.querySelectorAll(`#modal [data-idea-note="${CSS.escape(id)}"]`);
    for (const node of nodes) {
      node.textContent = text;
      node.classList.toggle('bad', !!bad);
      node.setAttribute('role', bad ? 'alert' : 'status');
    }
    if (!nodes.length && text) say(text);
  }

  /* ---------- Вход по требованию: гость возвращается к начатому действию ---------- */
  function needLogin(intent) {
    try {
      sessionStorage.setItem(RETURN_KEY, JSON.stringify({ kind: intent.kind, id: intent.id || '', at: Date.now() }));
    } catch {
      /* хранилище недоступно: после входа раздел откроется вручную */
    }
    if (typeof openAuth !== 'function') return;
    view('auth:ideas', () => openAuth());
    openAuth();
    const lead = document.querySelector('#modal .auth-lead-v65');
    if (!lead) return;
    /* Окно входа обращается на «ты» — подсказка в нём написана так же. */
    lead.textContent =
      intent.kind === 'vote'
        ? 'Войди, чтобы поддержать идею' + (intent.title ? ' «' + intent.title + '»' : '')
        : intent.kind === 'report'
          ? 'Войди, чтобы пожаловаться на идею'
          : 'Войди, чтобы предложить идею';
    lead.classList.add('auth-ideas-lead-v126');
    lead.parentNode.querySelector('.auth-ideas-v126')?.remove();
    const hint = document.createElement('p');
    hint.className = 'auth-draft-v113 auth-ideas-v126';
    hint.textContent =
      intent.kind === 'create'
        ? 'После входа откроется форма идеи.'
        : intent.kind === 'report'
          ? 'После входа откроется эта идея и форма жалобы.'
          : 'После входа откроется эта идея — останется нажать «Поддержать».';
    lead.after(hint);
  }
  function readReturn() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) || 'null');
      if (
        !saved ||
        !['vote', 'create', 'report'].includes(saved.kind) ||
        Date.now() - Number(saved.at) > 30 * 60000 ||
        (saved.kind !== 'create' && !UUID.test(String(saved.id)))
      ) {
        sessionStorage.removeItem(RETURN_KEY);
        return null;
      }
      return saved;
    } catch {
      return null;
    }
  }
  const dropReturn = () => {
    try {
      sessionStorage.removeItem(RETURN_KEY);
    } catch {
      /* хранилище недоступно */
    }
  };
  const waiting = key => {
    try {
      return !!localStorage.getItem(key);
    } catch {
      return false;
    }
  };
  async function restore(expected, tries = 0) {
    clearTimeout(returnTimer);
    if (me() !== expected) return;
    const saved = readReturn();
    if (!saved) return;
    const again = () => {
      if (tries < 60) returnTimer = setTimeout(() => restore(expected, tries + 1), 500);
      else dropReturn();
    };
    const ready = typeof profile !== 'undefined' && profile && profile.id === expected;
    /* Черновик желания и возврат в карточку желания открываются первыми; идеи — после них. */
    if (document.visibilityState === 'hidden' || overlayOpen() || (!ready && tries < 16)) return again();
    if (
      tries < 40 &&
      (gimmiDrafts.returning || ['gimi_same_return_v108', 'gimi_offer_return_v115'].some(waiting))
    )
      return again();
    dropReturn();
    if (saved.kind === 'create') return openForm();
    return openIdea(saved.id, { after: saved.kind });
  }

  /* ---------- Список ---------- */
  function shellMarkup() {
    const option = (value, label, current) =>
      `<option value="${value}" ${current === value ? 'selected' : ''}>${label}</option>`;
    return `<p class="small muted">Предложи, что улучшить в ГИММИ, и поддержи идеи других. ${NO_PROMISE}</p>
      <button type="button" class="btn block" data-ideas-new data-main-action-v51>Предложить идею</button>
      <form class="ideas-search-v126" role="search" data-ideas-search novalidate>
        <input class="field" type="search" name="q" maxlength="100" placeholder="Поиск по идеям" aria-label="Поиск по идеям" value="${safe(filters.q)}" autocomplete="off">
        <button class="btn ghost" type="button" data-ideas-find>Найти</button>
      </form>
      <div class="ideas-filters-v126">
        <label class="fieldset"><span class="fieldlabel">Сортировка</span><select class="field" name="sort" data-ideas-sort>${option('new', 'Сначала новые', filters.sort)}${option('votes', 'По числу голосов', filters.sort)}</select></label>
        <label class="fieldset"><span class="fieldlabel">Статус</span><select class="field" name="status" data-ideas-status>${option('', 'Все статусы', filters.status)}${Object.entries(
          STATUS
        )
          .map(([value, label]) => option(value, label, filters.status))
          .join('')}</select></label>
      </div>
      <div class="ideas-scope-v126" role="group" aria-label="Какие идеи показать" data-ideas-scopes></div>
      <p class="small muted ideas-count-v126" role="status" data-ideas-count></p>
      <div class="ideas-list-v126" data-ideas-list aria-live="polite"><p class="loader">Загрузка…</p></div>
      <div class="ideas-pager-v126" data-ideas-pager hidden></div>`;
  }
  function scopesMarkup(data) {
    const item = (scope, label) =>
      `<button type="button" class="btn ghost" data-ideas-scope="${scope}" aria-pressed="${filters.scope === scope}">${label}</button>`;
    let html = '';
    if (data.signed_in)
      html +=
        item('all', 'Все идеи') +
        item('mine', `Мои идеи${Number(data.mine_total) ? ' · ' + Number(data.mine_total) : ''}`);
    if (data.admin)
      html +=
        item('reported', `Жалобы${Number(data.reports_new) ? ' · ' + Number(data.reports_new) : ''}`) +
        item('hidden', `Скрытые${Number(data.hidden_total) ? ' · ' + Number(data.hidden_total) : ''}`);
    return html;
  }
  async function loadList(host, focusList = false) {
    const list = host.querySelector('[data-ideas-list]'),
      pager = host.querySelector('[data-ideas-pager]'),
      count = host.querySelector('[data-ideas-count]'),
      scopes = host.querySelector('[data-ideas-scopes]');
    const stamp = stampNow(),
      seq = ++listSeq,
      asked = { ...filters };
    list.setAttribute('aria-busy', 'true');
    let data;
    try {
      data = await rpc('list', {
        q: asked.q,
        sort: asked.sort,
        status: asked.status,
        scope: asked.scope,
        offset: asked.offset,
        limit: PAGE
      });
    } catch (error) {
      if (stamp !== stampNow() || seq !== listSeq || !host.isConnected) return;
      list.removeAttribute('aria-busy');
      pager.hidden = true;
      count.textContent = '';
      list.innerHTML = `<p class="notice" role="alert">${safe(reason(error))}</p>${missing(error) ? '' : '<button type="button" class="btn block" data-ideas-retry>Повторить</button>'}`;
      return;
    }
    if (stamp !== stampNow() || seq !== listSeq || !host.isConnected) return;
    list.removeAttribute('aria-busy');
    if (data.rules) rules = { ...rules, ...data.rules };
    const total = Number(data.total) || 0,
      items = data.items || [];
    if (!items.length && total > 0 && asked.offset > 0) {
      filters.offset = Math.max(0, (Math.ceil(total / PAGE) - 1) * PAGE);
      return loadList(host, focusList);
    }
    scopes.innerHTML = scopesMarkup(data);
    scopes.hidden = !scopes.innerHTML;
    const filtered = !!(asked.q || asked.status);
    count.textContent = data.short_query
      ? 'Для поиска введи хотя бы два символа.'
      : total
        ? `${asked.scope === 'mine' ? 'Твоих идей' : filtered ? 'Найдено идей' : 'Идей'}: ${total}`
        : '';
    list.innerHTML =
      items.map(idea => cardMarkup(idea)).join('') ||
      `<p class="empty">${data.short_query ? 'Слишком короткий запрос.' : asked.scope === 'mine' ? (filtered ? 'Среди твоих идей таких нет.' : 'У тебя пока нет идей.') : asked.scope === 'reported' ? 'Новых жалоб нет.' : asked.scope === 'hidden' ? 'Скрытых идей нет.' : filtered ? 'По этому запросу идей нет. Измени поиск или предложи свою идею.' : 'Идей пока нет. Предложи первую.'}</p>`;
    const from = total ? asked.offset + 1 : 0,
      to = Math.min(total, asked.offset + items.length);
    pager.hidden = total <= PAGE;
    pager.innerHTML = `<button type="button" class="btn ghost" data-ideas-page="${Math.max(0, asked.offset - PAGE)}" ${asked.offset > 0 ? '' : 'disabled'} aria-label="Предыдущая страница идей">← Назад</button><span class="small" data-ideas-range>${from}–${to} из ${total}</span><button type="button" class="btn ghost" data-ideas-page="${asked.offset + PAGE}" ${to < total ? '' : 'disabled'} aria-label="Следующая страница идей">Дальше →</button>`;
    if (focusList) {
      list.setAttribute('tabindex', '-1');
      list.focus({ preventScroll: true });
      host.querySelector('[data-ideas-search]')?.scrollIntoView({ block: 'start' });
    } else if (focusCard)
      list
        .querySelector(`[data-idea-card-v126="${CSS.escape(focusCard)}"] .idea-title-v126`)
        ?.focus({ preventScroll: true });
    focusCard = '';
  }
  function openList(trigger) {
    fresh();
    if (trigger || !overlayOpen()) {
      const active = trigger || document.activeElement;
      opener = active && active !== document.body && typeof active.focus === 'function' ? active : null;
    }
    view('ideas', () => openList());
    modal({ title: 'Идеи для ГИММИ', body: '<section class="ideas-v126" data-ideas-v126></section>' });
    const host = document.querySelector('#modal [data-ideas-v126]');
    if (!host) return;
    host.innerHTML = shellMarkup();
    const reload = (focusList = false) => loadList(host, focusList);
    const search = host.querySelector('[data-ideas-search]');
    const find = () => {
      filters.q = String(search.elements.q.value || '').trim();
      filters.offset = 0;
      return reload();
    };
    search.addEventListener('submit', event => {
      event.preventDefault();
      find();
    });
    host.querySelector('[data-ideas-search] [name=q]').addEventListener('search', event => {
      if (!event.target.value && filters.q) {
        filters.q = '';
        filters.offset = 0;
        reload();
      }
    });
    host.querySelector('[data-ideas-sort]').addEventListener('change', event => {
      filters.sort = event.target.value === 'votes' ? 'votes' : 'new';
      filters.offset = 0;
      reload();
    });
    host.querySelector('[data-ideas-status]').addEventListener('change', event => {
      filters.status = STATUS[event.target.value] ? event.target.value : '';
      filters.offset = 0;
      reload();
    });
    host.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || !host.contains(target)) return;
      if (target.dataset.ideasScope) {
        filters.scope = target.dataset.ideasScope;
        filters.offset = 0;
        return reload();
      }
      if (target.dataset.ideasPage !== undefined && !target.disabled) {
        filters.offset = Math.max(0, Number(target.dataset.ideasPage) || 0);
        return reload(true);
      }
      if (target.hasAttribute('data-ideas-retry')) return reload();
      if (target.hasAttribute('data-ideas-find')) return find();
      if (target.hasAttribute('data-ideas-new')) return me() ? openForm() : needLogin({ kind: 'create' });
      if (target.dataset.ideaOpen) {
        focusCard = target.dataset.ideaOpen;
        return openIdea(target.dataset.ideaOpen);
      }
      if (target.dataset.ideaVote) return vote(target);
    });
    return reload();
  }

  /* ---------- Голос ---------- */
  async function vote(button) {
    const id = button.dataset.ideaVote;
    if (!me()) return needLogin({ kind: 'vote', id, title: button.dataset.title || '' });
    if (button.dataset.busy) return;
    const on = button.getAttribute('aria-pressed') !== 'true',
      stamp = stampNow();
    button.dataset.busy = '1';
    button.setAttribute('aria-busy', 'true');
    note(id, '');
    try {
      const result = await rpc('vote', { id, on });
      if (stamp !== stampNow()) return;
      paintVote(id, result.voted, result.votes);
      note(
        id,
        result.voted
          ? `Голос учтён. Всего: ${votesText(result.votes)}.`
          : `Голос снят. Всего: ${votesText(result.votes)}.`
      );
    } catch (error) {
      if (stamp !== stampNow()) return;
      note(
        id,
        gone(error)
          ? 'Идея недоступна: её скрыли или удалили.'
          : offline(error)
            ? 'Голос не сохранён: нет связи. Нажми ещё раз — повтор безопасен.'
            : reason(error),
        true
      );
    } finally {
      delete button.dataset.busy;
      button.removeAttribute('aria-busy');
    }
  }

  /* ---------- Карточка идеи ---------- */
  function adminMarkup(idea, data) {
    const reports = data.reports || [],
      events = data.events || [],
      unresolved = reports.filter(r => r.status === 'new');
    const eventText = e =>
      e.kind === 'created'
        ? 'Идея отправлена'
        : e.kind === 'edited'
          ? 'Автор изменил текст'
          : e.kind === 'status'
            ? `Статус: ${STATUS[e.from] || e.from} → ${STATUS[e.to] || e.to}`
            : e.kind === 'reply'
              ? 'Изменён официальный ответ'
              : e.kind === 'hidden'
                ? `Идея скрыта: ${e.note || ''}`
                : e.kind === 'unhidden'
                  ? 'Идея возвращена в список'
                  : e.kind === 'reports_dismissed'
                    ? `Жалобы отклонены: ${e.note || ''}`
                    : e.kind;
    return `<section class="idea-admin-v126" aria-label="Управление идеей" data-idea-admin>
      <h3>Управление · администрация</h3>
      <form data-idea-admin-form novalidate>
        <label class="fieldset"><span class="fieldlabel">Статус</span><select class="field" name="status">${Object.entries(
          STATUS
        )
          .map(
            ([value, label]) => `<option value="${value}" ${idea.status === value ? 'selected' : ''}>${label}</option>`
          )
          .join('')}</select></label>
        <label class="fieldset"><span class="fieldlabel">Официальный ответ — увидят все посетители</span><textarea class="field" name="reply" rows="4" maxlength="2000">${safe(idea.reply || '')}</textarea></label>
        <label class="fieldset" data-idea-release ${idea.status === 'done' ? '' : 'hidden'}><span class="fieldlabel">Версия сайта или пояснение о выпущенном изменении — необязательно</span><input class="field" name="release_note" maxlength="300" value="${safe(idea.release_note || '')}" placeholder="Например: v126 или «Доступно в профиле»" autocomplete="off"></label>
        <p class="small muted">Автор получит уведомление на сайте со ссылкой на идею.</p>
        <p class="notice" role="alert" data-idea-admin-error hidden></p>
        <button class="btn block" type="submit">Сохранить статус и ответ</button>
      </form>
      <h4>Жалобы${reports.length ? ' · ' + reports.length : ''}</h4>
      ${reports.map(r => `<p class="small idea-report-row-v126"><b>${safe(REASON[r.reason] || r.reason)}</b>${r.details ? ' — ' + safe(r.details) : ''}<br><span class="muted">${safe(moment(r.created_at))} · ${r.status === 'new' ? 'новая' : r.status === 'hidden' ? 'идея скрыта' : 'отклонена'}</span></p>`).join('') || '<p class="small muted">Жалоб нет.</p>'}
      ${unresolved.length ? '<button type="button" class="btn ghost block" data-idea-dismiss>Отклонить новые жалобы</button>' : ''}
      ${
        idea.hidden
          ? `<p class="notice small">Идея скрыта${idea.hidden_at ? ' ' + safe(moment(idea.hidden_at)) : ''}. Причина: ${safe(idea.hidden_reason || '')}</p><button type="button" class="btn ghost block" data-idea-unhide>Вернуть идею в список</button>`
          : `<form data-idea-hide-form novalidate><label class="fieldset"><span class="fieldlabel">Причина скрытия — её увидит автор</span><input class="field" name="reason" maxlength="300" autocomplete="off"></label><button class="btn warn block" type="submit">Скрыть идею</button></form>`
      }
      <p class="notice" role="alert" data-idea-moderation-error hidden></p>
      <details class="idea-events-v126"><summary>История изменений</summary>${events.map(e => `<p class="small">${safe(eventText(e))}<br><span class="muted">${safe(moment(e.at))}${e.by_admin ? ' · администрация' : ''}</span></p>`).join('') || '<p class="small muted">Записей нет.</p>'}</details>
      <p class="small muted idea-service-v126">Служебно, видно только администрации: автор ${safe(idea.author_id || '')}</p>
    </section>`;
  }
  function ideaMarkup(data) {
    const idea = data.idea;
    const ownerNote = idea.mine
      ? idea.hidden
        ? ''
        : idea.can_edit
          ? '<p class="small muted">Изменить или убрать идею можно, пока у неё статус «Новое» и нет ответа администрации.</p>'
          : '<p class="small muted">Администрация уже рассматривает идею или ответила на неё: текст больше не меняется.</p>'
      : '';
    return `<div class="idea-chips-v126">${statusChip(idea)}${flags(idea)}</div>
      <h3 class="idea-heading-v126" tabindex="-1">${safe(idea.title)}</h3>
      <p class="small muted">№ ${Number(idea.number) || ''} · ${byline(idea)}${idea.edited_at ? ' ' + safe(day(idea.edited_at)) : ''}</p>
      ${idea.hidden ? `<p class="notice" role="status">${idea.mine ? 'Идея скрыта модератором и не видна другим посетителям.' : 'Идея скрыта и не видна посетителям.'} Причина: ${safe(idea.hidden_reason || 'не указана')}</p>` : ''}
      <p class="idea-full-v126">${safe(idea.description)}</p>
      ${idea.status === 'done' && idea.release_note ? `<p class="idea-release-v126"><b>Выпущено:</b> ${safe(idea.release_note)}</p>` : ''}
      ${idea.reply ? `<section class="idea-reply-v126" aria-label="Ответ администрации"><b>Ответ администрации</b><p class="idea-reply-text-v126">${safe(idea.reply)}</p>${idea.replied_at ? `<p class="small muted">${safe(day(idea.replied_at))}</p>` : ''}</section>` : ''}
      <div class="idea-bar-v126 idea-bar-main-v126">${votesMark(idea)}${idea.hidden ? '' : voteButton(idea)}</div>
      <p class="small idea-note-v126" role="status" data-idea-note="${safe(idea.id)}"></p>
      <p class="small muted">${NO_PROMISE}</p>
      ${ownerNote}
      ${idea.mine && (idea.can_edit || idea.can_delete) ? `<div class="idea-own-v126">${idea.can_edit ? '<button type="button" class="btn ghost" data-idea-edit>Изменить</button>' : ''}${idea.can_delete ? '<button type="button" class="btn ghost" data-idea-delete>Убрать идею</button>' : ''}</div>` : ''}
      ${
        !idea.mine && !idea.hidden
          ? idea.reported
            ? '<p class="small muted" data-idea-reported>Жалоба отправлена. Модератор рассмотрит жалобу.</p>'
            : `<button type="button" class="mini-link idea-report-link-v126" data-idea-report aria-expanded="false">Пожаловаться на идею</button>
           <form class="idea-report-v126" data-idea-report-form hidden novalidate>
             <fieldset><legend class="fieldlabel">Что не так с идеей</legend>${REASONS.map(([value, label]) => `<label class="idea-reason-v126"><input type="radio" name="reason" value="${value}"><span>${label}</span></label>`).join('')}</fieldset>
             <label class="fieldset"><span class="fieldlabel">Пояснение — необязательно</span><textarea class="field" name="details" rows="2" maxlength="500"></textarea></label>
             <p class="small muted">Жалобу увидит только модератор. Не больше ${Number(rules.reports_per_day) || 5} жалоб в сутки.</p>
             <p class="notice" role="alert" data-idea-report-error hidden></p>
             <button class="btn block" type="submit">Отправить жалобу</button>
           </form>`
          : ''
      }
      ${data.admin ? adminMarkup(idea, data) : ''}
      <button type="button" class="btn ghost block" data-ideas-back>К списку идей</button>`;
  }
  const toList = () => (cameFrom('ideas') ? back() : openList());
  function drawIdea(host, data, opts = {}) {
    const idea = data.idea,
      id = idea.id;
    host.innerHTML = ideaMarkup(data);
    const flash = (selector, text) => {
      const box = host.querySelector(selector);
      if (box) {
        box.textContent = text;
        box.hidden = !text;
      }
    };
    const reload = hint => loadIdea(host, id, hint ? { message: hint } : {});
    if (opts.message) note(id, opts.message);

    host.onclick = async event => {
      const target = event.target.closest('button');
      if (!target || !host.contains(target)) return;
      if (target.dataset.ideaVote) return vote(target);
      if (target.hasAttribute('data-ideas-back')) return toList();
      if (target.hasAttribute('data-idea-edit')) return openForm(id);
      if (target.hasAttribute('data-idea-report')) {
        if (!me()) return needLogin({ kind: 'report', id });
        const form = host.querySelector('[data-idea-report-form]'),
          open = form.hidden;
        form.hidden = !open;
        target.setAttribute('aria-expanded', String(open));
        if (open) form.querySelector('input[name=reason]')?.focus();
        return;
      }
      if (target.hasAttribute('data-idea-delete')) {
        if (target.dataset.armed !== '1') {
          target.dataset.armed = '1';
          target.textContent = 'Подтвердить: убрать идею';
          setTimeout(() => {
            if (target.isConnected && target.dataset.armed === '1') {
              delete target.dataset.armed;
              target.textContent = 'Убрать идею';
            }
          }, 7000);
          return;
        }
        if (target.dataset.busy) return;
        const stamp = stampNow();
        target.dataset.busy = '1';
        try {
          await rpc('delete', { id });
          if (stamp !== stampNow()) return;
          dropDraft(id);
          say('Идея убрана');
          return toList();
        } catch (error) {
          if (stamp !== stampNow() || !host.isConnected) return;
          delete target.dataset.busy;
          delete target.dataset.armed;
          target.textContent = 'Убрать идею';
          note(id, reason(error), true);
        }
        return;
      }
      if (target.hasAttribute('data-idea-dismiss') || target.hasAttribute('data-idea-unhide')) {
        if (target.dataset.busy) return;
        const stamp = stampNow(),
          unhide = target.hasAttribute('data-idea-unhide');
        target.dataset.busy = '1';
        flash('[data-idea-moderation-error]', '');
        try {
          if (unhide) await rpc('admin_hide', { id, hidden: false });
          else await rpc('admin_dismiss', { id });
          if (stamp !== stampNow() || !host.isConnected) return;
          return reload(unhide ? 'Идея снова видна всем посетителям.' : 'Жалобы отклонены.');
        } catch (error) {
          if (stamp !== stampNow() || !host.isConnected) return;
          delete target.dataset.busy;
          flash('[data-idea-moderation-error]', reason(error));
        }
      }
    };

    const report = host.querySelector('[data-idea-report-form]');
    report?.addEventListener('submit', async event => {
      event.preventDefault();
      if (report.dataset.busy) return;
      const values = new FormData(report),
        why = String(values.get('reason') || ''),
        details = String(values.get('details') || '').trim();
      if (!why) return flash('[data-idea-report-error]', 'Выбери причину жалобы.');
      if (why === 'other' && details.length < 5)
        return flash('[data-idea-report-error]', 'Для причины «Другое» коротко опиши, что не так.');
      const stamp = stampNow(),
        submit = report.querySelector('[type=submit]');
      report.dataset.busy = '1';
      submit.disabled = true;
      flash('[data-idea-report-error]', '');
      try {
        await rpc('report', { id, reason: why, details });
        if (stamp !== stampNow() || !host.isConnected) return;
        return reload('Жалоба отправлена. Модератор её рассмотрит.');
      } catch (error) {
        if (stamp !== stampNow() || !host.isConnected) return;
        delete report.dataset.busy;
        submit.disabled = false;
        flash('[data-idea-report-error]', gone(error) ? 'Идея уже недоступна: её скрыли или удалили.' : reason(error));
      }
    });

    const admin = host.querySelector('[data-idea-admin-form]');
    if (admin) {
      admin.elements.status.addEventListener('change', () => {
        host.querySelector('[data-idea-release]').hidden = admin.elements.status.value !== 'done';
      });
      admin.addEventListener('submit', async event => {
        event.preventDefault();
        if (admin.dataset.busy) return;
        const stamp = stampNow(),
          submit = admin.querySelector('[type=submit]'),
          status = admin.elements.status.value;
        admin.dataset.busy = '1';
        submit.disabled = true;
        flash('[data-idea-admin-error]', '');
        try {
          const result = await rpc('admin_set', {
            id,
            status,
            reply: admin.elements.reply.value,
            release_note: status === 'done' ? admin.elements.release_note.value : '',
            revision: idea.revision
          });
          if (stamp !== stampNow() || !host.isConnected) return;
          return reload(result.changed ? 'Сохранено. Автор получит уведомление.' : 'Изменений нет.');
        } catch (error) {
          if (stamp !== stampNow() || !host.isConnected) return;
          delete admin.dataset.busy;
          submit.disabled = false;
          flash(
            '[data-idea-admin-error]',
            reason(error) + (error?.code === '40001' ? '' : ' Текст ответа сохранён в поле.')
          );
        }
      });
    }
    const hide = host.querySelector('[data-idea-hide-form]');
    hide?.addEventListener('submit', async event => {
      event.preventDefault();
      if (hide.dataset.busy) return;
      const why = hide.elements.reason.value.trim();
      if (why.length < 4) {
        flash('[data-idea-moderation-error]', 'Укажи причину скрытия: её увидит автор.');
        hide.elements.reason.focus();
        return;
      }
      const stamp = stampNow(),
        submit = hide.querySelector('[type=submit]');
      hide.dataset.busy = '1';
      submit.disabled = true;
      flash('[data-idea-moderation-error]', '');
      try {
        await rpc('admin_hide', { id, hidden: true, reason: why });
        if (stamp !== stampNow() || !host.isConnected) return;
        return reload('Идея скрыта. Автор получит уведомление с причиной.');
      } catch (error) {
        if (stamp !== stampNow() || !host.isConnected) return;
        delete hide.dataset.busy;
        submit.disabled = false;
        flash('[data-idea-moderation-error]', reason(error));
      }
    });

    /* Возврат после входа: голос человек отдаёт сам, форма жалобы только открывается. */
    const reportLink = host.querySelector('[data-idea-report]');
    if (opts.after === 'vote') {
      note(
        id,
        idea.voted ? 'Вход выполнен. Твой голос уже учтён.' : 'Вход выполнен. Нажми «Поддержать», чтобы отдать голос.'
      );
      host.querySelector('[data-idea-vote]')?.focus();
    } else if (opts.after === 'report' && reportLink && me()) reportLink.click();
    else if (opts.focus !== false) host.querySelector('.idea-heading-v126')?.focus({ preventScroll: true });
  }
  async function loadIdea(host, id, opts = {}) {
    const stamp = stampNow();
    let data;
    try {
      data = await rpc('get', { id });
    } catch (error) {
      if (stamp !== stampNow() || !host.isConnected) return;
      const lost = gone(error);
      host.innerHTML = `<p class="notice" role="alert">${safe(lost ? 'Идея недоступна: её скрыли или удалили.' : reason(error))}</p>${lost || missing(error) ? '' : '<button type="button" class="btn block" data-idea-retry>Повторить</button>'}<button type="button" class="btn ghost block" data-ideas-back>К списку идей</button>`;
      host.onclick = event => {
        const target = event.target.closest('button');
        if (!target) return;
        if (target.hasAttribute('data-idea-retry')) {
          host.innerHTML = '<p class="loader">Загрузка…</p>';
          return loadIdea(host, id, opts);
        }
        if (target.hasAttribute('data-ideas-back')) return toList();
      };
      return;
    }
    if (stamp !== stampNow() || !host.isConnected) return;
    drawIdea(host, data, opts);
  }
  function openIdea(id, opts = {}) {
    fresh();
    if (!UUID.test(String(id))) return;
    view('idea:' + id, () => openIdea(id, { focus: false }));
    modal({
      title: 'Идея',
      body: `<section class="idea-view-v126" data-idea-view-v126="${safe(id)}"><p class="loader">Загрузка…</p></section>`
    });
    const host = document.querySelector('#modal [data-idea-view-v126]');
    if (!host) return;
    return loadIdea(host, id, opts);
  }

  /* ---------- Черновик на устройстве: отдельно для каждого аккаунта ---------- */
  const draftKey = id => DRAFT_KEY + me() + (id ? ':' + id : '');
  function readDraft(id) {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey(id)) || 'null');
      return saved && typeof saved.title === 'string' && typeof saved.description === 'string' ? saved : null;
    } catch {
      return null;
    }
  }
  function writeDraft(id, draft) {
    try {
      localStorage.setItem(draftKey(id), JSON.stringify({ ...draft, at: Date.now() }));
    } catch {
      /* текст остаётся в форме */
    }
  }
  function dropDraft(id) {
    try {
      localStorage.removeItem(draftKey(id));
    } catch {
      /* хранилище недоступно */
    }
  }

  /* ---------- Форма: новая идея и правка ---------- */
  async function openForm(id = null) {
    if (typeof requireAuth === 'function' ? !requireAuth() : !me()) return;
    fresh();
    view('idea-form:' + (id || 'new'), () => openForm(id));
    modal({
      title: id ? 'Изменить идею' : 'Новая идея',
      body: '<section class="idea-form-v126" data-idea-form-host-v126><p class="loader">Загрузка…</p></section>'
    });
    const host = document.querySelector('#modal [data-idea-form-host-v126]'),
      stamp = stampNow();
    if (!host) return;
    let idea = null;
    if (id) {
      try {
        idea = (await rpc('get', { id })).idea;
      } catch (error) {
        if (stamp !== stampNow() || !host.isConnected) return;
        host.innerHTML = `<p class="notice" role="alert">${safe(gone(error) ? 'Идея недоступна: её скрыли или удалили.' : reason(error))}</p><button type="button" class="btn ghost block" data-idea-form-back>Назад</button>`;
        host.querySelector('[data-idea-form-back]').addEventListener('click', () => back());
        return;
      }
      if (stamp !== stampNow() || !host.isConnected) return;
      if (!idea.mine || !idea.can_edit) {
        dropDraft(id);
        host.innerHTML = `<p class="notice" role="alert">${idea.mine ? 'Администрация уже рассматривает идею или ответила на неё: текст больше не меняется.' : 'Изменить идею может только её автор.'}</p><button type="button" class="btn ghost block" data-idea-form-back>Назад</button>`;
        host.querySelector('[data-idea-form-back]').addEventListener('click', () => back());
        return;
      }
    }
    const saved = readDraft(id);
    const state = { token: saved?.token || '', sig: saved?.sig || '', shownFor: '', shown: [], ackFor: '' };
    const start =
      saved && (!id || saved.revision === idea.revision)
        ? saved
        : idea
          ? { title: idea.title, description: idea.description }
          : { title: '', description: '' };
    const name = typeof profile !== 'undefined' && profile?.display_name ? String(profile.display_name).trim() : '';
    host.innerHTML = `<form data-idea-form-v126 novalidate>
        <p class="notice small" data-idea-public-note>Название и описание увидят все посетители ГИММИ, в том числе без входа.${name ? ` Рядом будет имя из твоего профиля: «${safe(name)}».` : ' Рядом будет имя из твоего профиля.'} Почта и телефон не показываются. Не пиши в тексте телефоны, адреса почты, ссылки и чужие личные данные — такую идею сервер не примет.</p>
        ${saved && !id ? '<p class="small muted" role="status" data-idea-draft-note>Восстановлен несохранённый текст с этого устройства.</p>' : ''}
        <label class="fieldset"><span class="fieldlabel">Название</span><input class="field" name="title" maxlength="${Number(rules.title_max) || 120}" required autocomplete="off" placeholder="Коротко: что улучшить" value="${safe(start.title)}"><span class="small muted idea-counter-v126" data-idea-count="title"></span></label>
        <div class="idea-similar-v126" data-idea-similar aria-live="polite" hidden></div>
        <label class="fieldset"><span class="fieldlabel">Описание</span><textarea class="field" name="description" rows="6" maxlength="${Number(rules.description_max) || 2000}" required placeholder="Что изменить и чем это поможет">${safe(start.description)}</textarea><span class="small muted idea-counter-v126" data-idea-count="description"></span></label>
        <p class="small muted">${id ? 'Изменить идею можно, пока у неё статус «Новое» и нет ответа администрации.' : `Не больше ${Number(rules.ideas_per_day) || 3} идей в сутки. Идеи и голоса не расходуют лимит желаний.`} ${NO_PROMISE}</p>
        ${gimmiCore.pdNote()}<div class="notice" role="alert" data-idea-error hidden></div>
        <button class="btn block" type="submit" data-main-action-v51>${id ? 'Сохранить изменения' : 'Отправить идею'}</button>
        <button class="btn ghost block" type="button" data-idea-form-back>Назад</button>
      </form>`;
    const form = host.querySelector('form'),
      errorBox = form.querySelector('[data-idea-error]'),
      similarBox = form.querySelector('[data-idea-similar]'),
      submit = form.querySelector('[type=submit]');
    const label = submit.textContent,
      title = () => form.elements.title.value.replace(/\s+/g, ' ').trim(),
      description = () => form.elements.description.value.trim();
    const fail = (html, focusBox = true) => {
      errorBox.innerHTML = html;
      errorBox.hidden = !html;
      if (html && focusBox) errorBox.scrollIntoView({ block: 'nearest' });
    };
    const counters = () => {
      for (const [field, min, max] of [
        ['title', Number(rules.title_min) || 5, Number(rules.title_max) || 120],
        ['description', Number(rules.description_min) || 20, Number(rules.description_max) || 2000]
      ]) {
        const length = (field === 'title' ? title() : description()).length;
        form.querySelector(`[data-idea-count="${field}"]`).textContent =
          length < min ? `${length} из ${max} · минимум ${min}` : `${length} из ${max}`;
      }
    };
    let saveTimer = 0,
      similarTimer = 0,
      similarSeq = 0;
    const keep = () => {
      if (stamp !== stampNow()) return;
      const draft = {
        title: form.elements.title.value,
        description: form.elements.description.value,
        token: state.token,
        sig: state.sig
      };
      if (id) draft.revision = idea.revision;
      if (!id && !draft.title.trim() && !draft.description.trim()) dropDraft(id);
      else writeDraft(id, draft);
    };
    const similarMarkup = (items, ask) =>
      `<p class="idea-similar-title-v126"><b>${ask ? 'Похожие идеи уже есть' : 'Возможно, такая идея уже есть'}</b></p><p class="small muted">Если твоя идея о том же — поддержи существующую: так у неё будет больше голосов.</p>${items.map(item => cardMarkup(item, true)).join('')}`;
    async function findSimilar() {
      const text = title(),
        seq = ++similarSeq;
      /* Короткое название и правка без смены названия: похожие идеи не предлагаются. */
      if (text.length < 4 || (id && text === idea.title)) {
        state.shownFor = text;
        state.shown = [];
        similarBox.hidden = true;
        similarBox.innerHTML = '';
        return [];
      }
      const data = await rpc('similar', id ? { title: text, id } : { title: text });
      if (stamp !== stampNow() || !form.isConnected || seq !== similarSeq) return null;
      state.shownFor = text;
      state.shown = data.items || [];
      similarBox.hidden = !state.shown.length;
      similarBox.innerHTML = state.shown.length ? similarMarkup(state.shown, state.ackFor === text) : '';
      return state.shown;
    }
    form.addEventListener('input', event => {
      counters();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(keep, 400);
      if (event.target === form.elements.title) {
        if (state.ackFor && state.ackFor !== title()) {
          state.ackFor = '';
          submit.textContent = label;
        }
        clearTimeout(similarTimer);
        similarTimer = setTimeout(() => {
          findSimilar().catch(() => {
            /* подбор повторится при отправке */
          });
        }, 600);
      }
    });
    form.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target) return;
      if (target.hasAttribute('data-idea-form-back')) {
        keep();
        return back();
      }
      if (target.dataset.ideaVote) return vote(target);
      if (target.dataset.ideaOpen) {
        keep();
        return openIdea(target.dataset.ideaOpen);
      }
      if (target.hasAttribute('data-idea-resend'))
        return form.requestSubmit ? form.requestSubmit(submit) : submit.click();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (form.dataset.busy) return;
      const text = title(),
        body = description();
      for (const field of [form.elements.title, form.elements.description]) field.removeAttribute('aria-invalid');
      const invalid = (field, message) => {
        field.setAttribute('aria-invalid', 'true');
        fail(safe(message));
        field.focus();
      };
      if (text.length < (Number(rules.title_min) || 5))
        return invalid(
          form.elements.title,
          `Название — от ${Number(rules.title_min) || 5} до ${Number(rules.title_max) || 120} символов.`
        );
      if (body.length < (Number(rules.description_min) || 20))
        return invalid(
          form.elements.description,
          `Описание — от ${Number(rules.description_min) || 20} до ${Number(rules.description_max) || 2000} символов: что изменить и чем это поможет.`
        );
      clearTimeout(saveTimer);
      clearTimeout(similarTimer);
      form.dataset.busy = '1';
      submit.disabled = true;
      submit.textContent = 'Отправляем…';
      fail('');
      const release = (text = label) => {
        delete form.dataset.busy;
        if (submit.isConnected) {
          submit.disabled = false;
          submit.textContent = text;
        }
      };
      try {
        /* Перед отправкой показываем похожие идеи; отправка — вторым нажатием. */
        if (state.ackFor !== text) {
          const items = state.shownFor === text ? state.shown : await findSimilar();
          if (stamp !== stampNow() || !form.isConnected) return;
          if (items === null) return release();
          if (items.length) {
            state.ackFor = text;
            similarBox.hidden = false;
            similarBox.innerHTML = similarMarkup(items, true);
            release(id ? 'Всё равно сохранить' : 'Всё равно отправить мою идею');
            similarBox.scrollIntoView({ block: 'start' });
            similarBox.querySelector('button')?.focus({ preventScroll: true });
            return;
          }
        }
        /* Повтор того же текста уходит с той же меткой: вторая идея не появится. */
        const sig = text + '\n' + body;
        if (!state.token || state.sig !== sig) {
          state.token = uuid();
          state.sig = sig;
        }
        keep();
        const result = id
          ? await rpc('update', { id, title: text, description: body, revision: idea.revision })
          : await rpc('create', { token: state.token, title: text, description: body });
        if (stamp !== stampNow()) return;
        if (result.reason === 'duplicate') {
          const other = result.existing || {};
          release(state.ackFor === text ? (id ? 'Всё равно сохранить' : 'Всё равно отправить мою идею') : label);
          if (!form.isConnected) return;
          fail(
            `<p>${other.mine ? 'У тебя уже есть идею с таким названием.' : 'Идея с таким названием уже есть — поддержи её вместо новой.'}</p>${cardMarkup(other, true)}`
          );
          return;
        }
        dropDraft(id);
        say(id ? (result.changed ? 'Изменения сохранены' : 'Изменений нет') : 'Идея опубликована');
        const opened = id || result.idea?.id;
        if (form.isConnected && overlayOpen()) await back();
        if (stamp !== stampNow()) return;
        if (!id && opened) return openIdea(opened, { message: 'Идея опубликована. Её видят все посетители.' });
      } catch (error) {
        if (stamp !== stampNow() || !form.isConnected) return;
        release(state.ackFor === text ? (id ? 'Всё равно сохранить' : 'Всё равно отправить мою идею') : label);
        if (error?.code === '40001' || gone(error)) dropDraft(id);
        fail(
          `<p>${safe(reason(error))}${offline(error) ? ' Текст сохранён в форме.' : ''}</p>${offline(error) ? '<button type="button" class="btn ghost" data-idea-resend>Повторить</button>' : ''}`
        );
      }
    });
    counters();
    if (start.title.trim().length >= 4)
      findSimilar().catch(() => {
        /* подбор повторится при отправке */
      });
    form.elements.title.focus({ preventScroll: true });
  }

  /* ---------- Уведомления ---------- */
  async function markRead(noticeId) {
    try {
      if (noticeId && typeof db !== 'undefined' && db)
        await db
          .from('notifications')
          .update({ read_at: new Date().toISOString() })
          .eq('id', noticeId)
          .is('read_at', null);
      if (typeof notifications !== 'undefined') {
        const row = notifications.find(n => n.id === noticeId);
        if (row && !row.read_at) row.read_at = new Date().toISOString();
      }
      if (typeof updateBadge === 'function') updateBadge();
    } catch {
      /* отметка прочтения повторится при следующем открытии */
    }
  }
  async function openNotice(noticeId) {
    if (typeof requireAuth === 'function' ? !requireAuth() : !me()) return;
    const stamp = stampNow();
    try {
      const target = await rpc('notice_target', { id: noticeId });
      if (stamp !== stampNow()) return;
      await markRead(noticeId);
      if (stamp !== stampNow()) return;
      if (!target.idea_id) return say('Эта идея уже недоступна');
      /* Идея открыта из окна уведомлений: стрелка «назад» вернёт в него. */
      if (
        overlayOpen() &&
        document.querySelector('#modal #noticePanelV36') &&
        typeof openNotifications === 'function'
      ) {
        const reopen = () => {
          view('notices:ideas', reopen);
          return openNotifications();
        };
        view('notices:ideas', reopen);
      }
      return openIdea(target.idea_id);
    } catch (error) {
      if (stamp === stampNow()) say(reason(error));
    }
  }
  function accountChanged() {
    const now = me();
    fresh();
    if (now === seenUser) return;
    const before = seenUser;
    seenUser = now;
    clearTimeout(returnTimer);
    if (now && !before) restore(now);
    else if (now) dropReturn();
  }
  document.addEventListener('gimmi:refreshed', accountChanged);
  if (me() && readReturn()) restore(me());

  /* Окно закрыто — фокус возвращается на кнопку, с которой открыли раздел. */
  const overlay = document.getElementById('overlay');
  if (overlay && typeof MutationObserver === 'function')
    new MutationObserver(() => {
      if (overlayOpen() || !opener) return;
      /* Профиль мог перерисоваться: тогда берётся новая кнопка входа в раздел. */
      const button = opener.isConnected
        ? opener
        : opener.hasAttribute('data-ideas-entry-v126')
          ? document.querySelector('[data-ideas-entry-v126]')
          : null;
      opener = null;
      if (button && button.isConnected && button.offsetParent !== null) button.focus({ preventScroll: true });
    }).observe(overlay, { attributes: true, attributeFilter: ['class'] });

  window.gimiIdeasV126 = {
    open: openList,
    openIdea,
    openForm,
    openNotice,
    get unavailable() {
      return unavailable;
    }
  };
})();
