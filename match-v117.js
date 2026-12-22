/* Гимми v117 — объединение похожих желаний.
   После заполнения желания (в проверке перед публикацией) и в карточке своего желания показываются подходящие
   открытые совместные покупки и похожие желания — с объяснением простыми словами. Подбор делает сервер
   по категории, бренду, модели, характеристикам, городу или доставке и разрешённым альтернативам, без внешних
   сервисов. Никто не объединяется автоматически: вступить, создать группу или остаться с отдельным желанием
   человек решает сам; приглашённый автор принимает приглашение только своим ответом. Группа создаётся прежней
   формой и прежней серверной функцией: та же квота, а ключ создания закреплён за желанием на сервере, поэтому
   повтор запроса не создаёт вторую группу. */
(() => {
  'use strict';
  const safe = gimmiCore.esc;
  const say = text => {
    if (typeof toast === 'function') toast(text);
  };
  const rub = gimmiCore.money;
  const day = value => {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : '';
  };
  const DISMISS = 'gimi-match-separate-v117';
  const ERRORS = [
    [/Group full/i, 'Группа уже набрана'],
    [/Group closed|Group not open/i, 'Набор в группу завершён'],
    [/Seller who bid/i, 'Ты участвуешь в этой группе как продавец'],
    [/Account suspended/i, 'Аккаунт ограничен'],
    [/Login required/i, 'Войди в аккаунт'],
    [/Daily group limit/i, 'За сутки можно создать не больше трёх групп']
  ];
  const message = error => {
    const text = error?.message || '';
    if (!text || /fetch|network|load failed/i.test(text))
      return 'Нет связи с сервером. Повтори — действие не задвоится.';
    return ERRORS.find(([pattern]) => pattern.test(text))?.[1] || text;
  };
  const cache = new Map(); // id желания → { data, at }
  const current = id => typeof viewCurrentV50 !== 'undefined' && viewCurrentV50?.key === 'request:' + id;

  async function rpc(action, data) {
    const { data: result, error } = await db.rpc('gimi_wish_match_v117', { p_action: action, p_data: data });
    if (error) throw error;
    /* Пустой ответ — не данные: вызывающий код обрабатывает это как обычную ошибку запроса. */
    if (result == null) throw new Error('Сервер вернул пустой ответ. Повтори попытку.');
    return result;
  }
  const dismissed = () => {
    try {
      return JSON.parse(localStorage.getItem(DISMISS) || '{}') || {};
    } catch {
      return {};
    }
  };
  const setDismissed = (id, on) => {
    try {
      const map = dismissed();
      if (on) map[id] = Date.now();
      else delete map[id];
      const keys = Object.keys(map)
        .sort((a, b) => map[b] - map[a])
        .slice(0, 100);
      localStorage.setItem(DISMISS, JSON.stringify(Object.fromEntries(keys.map(key => [key, map[key]]))));
    } catch {
      /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
    }
  };
  const crowdLink = id => {
    const url = new URL(location.href.split('#')[0]);
    url.search = '?crowd=' + id;
    return url.toString();
  };

  /* ---------- Общая разметка ---------- */
  const reasons = list =>
    Array.isArray(list) && list.length
      ? `<p class="small match-why-v117"><span class="muted">Почему подходит:</span> ${list.map(safe).join('; ')}.</p>`
      : '';
  const groupMeta = g =>
    [
      g.city,
      `${Number(g.members) || 0} из ${Number(g.target_size) || 0} участников`,
      g.ends_at ? 'сбор до ' + day(g.ends_at) : '',
      g.wanted_price ? 'желаемая цена ' + rub(g.wanted_price) + ' за штуку' : ''
    ]
      .filter(Boolean)
      .map(safe)
      .join(' · ');
  function groupCard(g, draft) {
    const view = draft
      ? `<a class="btn ghost" href="${safe(crowdLink(g.id))}" target="_blank" rel="noopener">Посмотреть группу</a>`
      : `<button class="btn ghost" type="button" data-match-view-group-v117="${safe(g.id)}">Посмотреть группу</button>`;
    const join = g.creator
      ? '<span class="chip">Ты организатор</span>'
      : g.joined
        ? '<span class="chip green">Ты уже участвуешь</span>'
        : `<button class="btn" type="button" data-match-join-v117="${safe(g.id)}" data-title="${safe(g.title)}">Присоединиться</button>`;
    return `<article class="card match-card-v117"><span class="chip">Совместная покупка</span><b>${safe(g.title)}</b><p class="small muted">${groupMeta(g)}</p>${reasons(g.reasons)}<div class="match-actions-v117">${view}${join}</div></article>`;
  }
  function wishCard(w, draft, myGroup) {
    let action = '';
    if (!draft) {
      action = `<button class="btn ghost" type="button" data-match-view-wish-v117="${safe(w.id)}">Посмотреть желание</button>`;
      if (myGroup?.open)
        action += w.invited
          ? '<span class="chip">Приглашение отправлено</span>'
          : `<button class="btn ghost" type="button" data-match-invite-v117="${safe(w.id)}">Пригласить в мою группу</button>`;
    }
    return `<article class="card match-card-v117"><span class="chip">Похожее желание</span><b>${safe(w.title)}</b><p class="small muted">${safe(w.city)}${w.budget ? ' · бюджет до ' + safe(rub(w.budget)) : ''}</p>${reasons(w.reasons)}${action ? `<div class="match-actions-v117">${action}</div>` : ''}</article>`;
  }

  /* ---------- Карточка своего желания ---------- */
  function wishMarkup(id, data) {
    const groups = data.groups || [],
      wishes = data.wishes || [],
      invites = data.invites || [],
      mine = data.my_group,
      hidden = !!dismissed()[id];
    let html = '<h3>Купить вместе</h3>';
    for (const invite of invites)
      html += `<article class="card match-card-v117 match-invite-v117"><span class="chip green">Приглашение</span><b>Тебя приглашают в совместную покупку «${safe(invite.group.title)}»</b><p class="small muted">${groupMeta(invite.group)}</p><p class="small">Решение за тобой. Желание останется твоим и не изменится, даже если ты вступишь в группу.</p><div class="match-actions-v117"><button class="btn ghost" type="button" data-match-view-group-v117="${safe(invite.group.id)}">Посмотреть группу</button><button class="btn" type="button" data-match-accept-v117="${safe(invite.id)}">Принять приглашение</button><button class="btn ghost" type="button" data-match-decline-v117="${safe(invite.id)}">Отклонить</button></div></article>`;
    if (mine)
      html += `<article class="card match-card-v117"><span class="chip">Твоя группа</span><b>${safe(mine.title)}</b><p class="small muted">Создана на основе этого желания · ${Number(mine.members) || 0} из ${Number(mine.target_size) || 0} участников · ${mine.open ? 'набор открыт' : 'набор завершён'}</p><div class="match-actions-v117"><button class="btn ghost" type="button" data-match-view-group-v117="${safe(mine.id)}">Открыть мою группу</button></div></article>`;
    if (!data.active)
      return (
        html +
        (invites.length || mine
          ? ''
          : '<p class="small muted">Подбор доступен для открытого желания без выбранного продавца.</p>')
      );
    if (hidden)
      return (
        html +
        `<p class="small muted">Твой выбор — продолжить с отдельным желанием — варианты объединения скрыты.</p><button class="mini-link" type="button" data-match-show-v117>Показать варианты объединения</button>`
      );
    if (groups.length)
      html += `<p class="small muted">Подходящие открытые совместные покупки:</p>${groups.map(g => groupCard(g, false)).join('')}`;
    if (wishes.length)
      html += `<p class="small muted">Похожие желания других покупателей${mine?.open ? ' — их авторов можно пригласить в твою группу' : ''}:</p>${wishes.map(w => wishCard(w, false, mine)).join('')}`;
    if (!groups.length && !wishes.length)
      html +=
        '<p class="small muted">Похожих совместных покупок и желаний пока нет. Можно собрать группу самому — вместе продавцы дают цену ниже.</p>';
    html += '<div class="match-actions-v117 match-main-actions-v117">';
    if (!mine?.open)
      html +=
        '<button class="btn ghost" type="button" data-match-create-v117>Создать совместную покупку на основе желания</button>';
    html +=
      '<button class="btn ghost" type="button" data-match-separate-v117>Продолжить с отдельным желанием</button></div>';
    html +=
      '<p class="small muted">Никто не объединяется автоматически. Это желание остаётся твоим и открытым, пока ты не решишь иначе. Подбор не расходует публикации.</p>';
    return html;
  }
  const pending = new Map();
  /* mark — состояние желания на момент чтения (статус и наличие сделки): изменилось — читаем заново. */
  function loadWish(id, fresh = false, mark = '') {
    const cached = cache.get(id);
    if (cached && !fresh && cached.mark === mark && Date.now() - cached.at < 20000) return Promise.resolve(cached.data);
    if (pending.has(id)) return pending.get(id);
    const task = (async () => {
      const data = await rpc('suggest', { request_id: id });
      cache.set(id, { data, at: Date.now(), mark });
      return data;
    })().finally(() => pending.delete(id));
    pending.set(id, task);
    return task;
  }
  async function decorateWish(id, fresh = false) {
    const host = document.getElementById('modal'),
      request = typeof requests !== 'undefined' ? requests.find(item => item.id === id) : null;
    if (!host || !request || !user || request.buyer_id !== user.id || !current(id)) return;
    let data;
    const hasDeal = typeof deals !== 'undefined' && deals.some(item => item.request_id === id);
    try {
      data = await loadWish(id, fresh, request.status + (hasDeal ? ':deal' : ''));
    } catch {
      return;
    }
    if (!current(id)) return;
    const old = host.querySelector('[data-match-v117]');
    const worth = data.active || (data.invites || []).length || data.my_group;
    if (!worth) {
      old?.remove();
      return;
    }
    const state = JSON.stringify([data, !!dismissed()[id]]);
    if (old?.dataset.matchState === state) return;
    const box = document.createElement('section');
    box.className = 'match-v117';
    box.dataset.matchV117 = id;
    box.dataset.matchState = state;
    box.innerHTML = wishMarkup(id, data);
    /* 164.3.15 (аудит, п. 046): подбор «Купить вместе» свёрнут, пока в нём нет приглашения или своей группы. */
    if (!(data.invites || []).length && !data.my_group) {
      const n = (data.groups || []).length + (data.wishes || []).length,
        open = old?.dataset.openV164 === '1';
      box.dataset.foldV164 = '';
      if (open) box.dataset.openV164 = '1';
      box.insertAdjacentHTML(
        'afterbegin',
        `<button type="button" class="fold-v164" data-action="fold164" aria-expanded="${open}"><b>Купить вместе</b><span>${n ? 'похожих: ' + n : 'собрать группу'}</span></button>`
      );
    }
    if (old) {
      old.replaceWith(box);
      return;
    }
    const anchor =
      host.querySelector('.request-actions-v49') || host.querySelector('#requestOffers')?.previousElementSibling;
    if (anchor) anchor.before(box);
    else host.append(box);
  }
  async function openWish(id) {
    try {
      if (typeof requests !== 'undefined' && !requests.some(item => item.id === id)) {
        const { data, error } = await db
          .from('requests')
          .select(
            'id,buyer_id,title,description,category,city,budget,status,created_at,is_hidden,image_paths,revision,valid_for_days,expires_at,last_confirmed_at,expired_at,quantity'
          )
          .eq('id', id)
          .maybeSingle();
        if (error) throw error;
        if (!data || data.is_hidden) return say('Это желание уже недоступно');
        requests.push(data);
      }
      showRequest(id);
    } catch (error) {
      say(message(error));
    }
  }

  /* ---------- Действия ---------- */
  let busy = false;
  async function guarded(button, work) {
    if (busy) return;
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    const stamp = typeof accountStampV29 === 'function' ? accountStampV29() : null;
    busy = true;
    if (button) button.disabled = true;
    try {
      await work(() => typeof accountCurrentV29 !== 'function' || accountCurrentV29(stamp));
    } catch (error) {
      say(message(error));
    } finally {
      busy = false;
      if (button?.isConnected) button.disabled = false;
    }
  }
  function joinGroup(button, groupId, wishId) {
    const title = button.dataset.title || 'группе';
    if (
      !confirm(
        `Присоединиться к совместной покупке «${title}»?\n\nЭто сбор интереса, а не заказ и не оплата. Твоё желание останется открытым и твоим.`
      )
    )
      return;
    return guarded(button, async alive => {
      const { error } = await db.rpc('hochu_crowd_membership_v200', { p_campaign_id: groupId, p_join: true });
      if (error) throw error;
      if (!alive()) return;
      try {
        if (typeof crowdHomeTimeV43 !== 'undefined') crowdHomeTimeV43 = 0;
      } catch {
        /* ignore: необязательный модуль не загружен — шаг пропускаем */
      }
      say('Теперь ты в группе. Желание осталось открытым — решать, что с ним делать, тебе.');
      if (wishId) {
        cache.delete(wishId);
        await decorateWish(wishId, true);
      } else {
        const card = button.closest('.match-card-v117');
        if (card) button.outerHTML = '<span class="chip green">Ты уже участвуешь</span>';
      }
    });
  }
  function fillCrowdForm(prefill, token, note) {
    if (typeof newCrowdV200 !== 'function') return;
    newCrowdV200();
    const form = document.getElementById('crowdFormV43');
    if (!form) return;
    try {
      if (token && typeof crowdDraftV43 !== 'undefined' && crowdDraftV43) crowdDraftV43.token = token;
    } catch {
      /* ignore: необязательный модуль не загружен — шаг пропускаем */
    }
    const set = (field, value) => {
      if (field && value !== undefined && value !== null) {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    set(form.elements.title, String(prefill.title || '').slice(0, 120));
    try {
      const group = typeof categoryGroup === 'function' ? categoryGroup(prefill.category) : null,
        parent = form.elements.categoryParent,
        child = form.elements.categoryChild;
      if (group && parent) {
        parent.value = group[1];
        changeCategoryPicker(parent, true);
        if (group[1] !== prefill.category && child) {
          child.value = prefill.category;
          changeCategoryPicker(child, false);
        }
      }
    } catch (e) {
      reportError('caught_error', 'match-v117', 'prefillCrowd', e);
    }
    set(form.elements.city, String(prefill.city || '').slice(0, 100));
    /* Личные условия покупателя (способ получения, сроки) в описание группы не переносим. */
    let brand = '';
    const lines = String(prefill.description || '')
      .split(/\r?\n/)
      .filter(line => {
        if (/^(Получение|Желаемый срок|Срок покупки|Дата выбора срока):/.test(line)) return false;
        const match = line.match(/^Бренд \/ марка:\s*(.+)$/);
        if (match && form.elements.detail_brand) {
          brand = match[1].trim();
          return false;
        }
        return true;
      });
    if (brand) set(form.elements.detail_brand, brand);
    set(
      form.elements.description,
      lines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, 900)
    );
    form.dispatchEvent(new Event('change', { bubbles: true }));
    const banner = document.createElement('p');
    banner.className = 'notice small';
    banner.dataset.matchBannerV117 = '';
    banner.textContent = note;
    form.prepend(banner);
  }
  function createFromWish(button, id) {
    return guarded(button, async alive => {
      const result = await rpc('group_token', { request_id: id });
      if (!alive()) return;
      if (result.existing) {
        say('По этому желанию уже есть твоя группа — открываем её');
        if (typeof openCrowdV43 === 'function') await openCrowdV43(result.campaign_id);
        return;
      }
      cache.delete(id);
      fillCrowdForm(
        result.prefill || {},
        result.token,
        'Группа создаётся на основе твоего желания. Проверь данные перед публикацией. Желание останется открытым и твоим; группа учитывается в месячном лимите как обычная публикация — один раз.'
      );
    });
  }
  function invite(button, wishId, targetId) {
    const mine = cache.get(wishId)?.data?.my_group;
    if (!mine?.open) return say('Сначала создай совместную покупку на основе желания');
    if (
      !confirm(
        'Отправить автору этого желания приглашение в твою группу?\n\nОн получит уведомление и сам решит, вступать или нет.'
      )
    )
      return;
    return guarded(button, async alive => {
      const result = await rpc('invite', { campaign_id: mine.id, request_id: targetId });
      if (!alive()) return;
      say(
        result.status === 'member'
          ? 'Этот человек уже участвует в твоей группе'
          : result.status === 'declined'
            ? 'Автор уже отклонил приглашение в эту группу'
            : result.already
              ? 'Приглашение уже отправлено'
              : 'Приглашение отправлено. Автор решит сам.'
      );
      cache.delete(wishId);
      await decorateWish(wishId, true);
    });
  }
  function respond(button, wishId, inviteId, accept) {
    if (
      accept &&
      !confirm(
        'Принять приглашение и вступить в группу?\n\nЭто сбор интереса, а не заказ и не оплата. Твоё желание останется открытым и твоим.'
      )
    )
      return;
    return guarded(button, async alive => {
      const result = await rpc('respond', { invite_id: inviteId, accept });
      if (!alive()) return;
      try {
        if (typeof crowdHomeTimeV43 !== 'undefined') crowdHomeTimeV43 = 0;
      } catch {
        /* ignore: необязательный модуль не загружен — шаг пропускаем */
      }
      say(result.status === 'accepted' ? 'Теперь ты в группе. Желание осталось открытым.' : 'Приглашение отклонено');
      cache.delete(wishId);
      await decorateWish(wishId, true);
    });
  }
  document.addEventListener('click', event => {
    const target = event.target.closest?.('button');
    if (!target) return;
    const box = target.closest('[data-match-v117]'),
      draft = target.closest('[data-match-draft-v117]');
    if (!box && !draft) return;
    const wishId = box?.dataset.matchV117 || null;
    if (target.dataset.matchViewGroupV117) {
      if (typeof openCrowdV43 === 'function') void openCrowdV43(target.dataset.matchViewGroupV117);
    } else if (target.dataset.matchViewWishV117) void openWish(target.dataset.matchViewWishV117);
    else if (target.dataset.matchJoinV117) void joinGroup(target, target.dataset.matchJoinV117, wishId);
    else if (target.dataset.matchInviteV117 && wishId) void invite(target, wishId, target.dataset.matchInviteV117);
    else if (target.dataset.matchAcceptV117 && wishId)
      void respond(target, wishId, target.dataset.matchAcceptV117, true);
    else if (target.dataset.matchDeclineV117 && wishId)
      void respond(target, wishId, target.dataset.matchDeclineV117, false);
    else if (target.matches('[data-match-create-v117]') && wishId) void createFromWish(target, wishId);
    else if (target.matches('[data-match-separate-v117]')) {
      if (wishId) {
        setDismissed(wishId, true);
        void decorateWish(wishId);
        say('Хорошо, желание остаётся отдельным');
      } else if (draft) {
        draft.remove();
        document.getElementById('wishPublishConfirmV42')?.focus();
      }
    } else if (target.matches('[data-match-show-v117]') && wishId) {
      setDismissed(wishId, false);
      void decorateWish(wishId);
    } else if (target.matches('[data-match-crowd-draft-v117]') && draft) {
      const prefill = draft.matchDraftV117;
      if (
        !prefill ||
        !confirm(
          'Открыть форму совместной покупки с этими данными?\n\nЧерновик желания сохранится на этом устройстве. Ничего не опубликуется, пока ты не подтвердишь.'
        )
      )
        return;
      fillCrowdForm(
        prefill,
        null,
        'Данные перенесены из черновика желания. Проверь их перед публикацией группы. Само желание не опубликовано — черновик сохранён на этом устройстве.'
      );
    }
  });

  /* ---------- Проверка перед публикацией: подбор по черновику ---------- */
  async function suggestDraft(form, preview) {
    const f = new FormData(form),
      category = String(f.get('category') || '');
    let description = '';
    try {
      description =
        typeof requestDescription === 'function' ? requestDescription(f, category) : String(f.get('description') || '');
    } catch {
      return;
    }
    const draft = {
      title: String(f.get('title') || '').trim(),
      category,
      city: String(f.get('city') || '').trim(),
      description,
      alt_options: f.getAll('alt_v117')
    };
    if (draft.title.length < 4 || !draft.category || !draft.city) return;
    let data;
    try {
      data = await rpc('suggest', draft);
    } catch {
      return;
    }
    const box = preview.box;
    if (
      typeof wishPreviewV42 === 'undefined' ||
      wishPreviewV42 !== preview ||
      !box?.isConnected ||
      box.querySelector('[data-match-draft-v117]')
    )
      return;
    const groups = data.groups || [],
      wishes = data.wishes || [];
    if (!groups.length && !wishes.length) return;
    const section = document.createElement('section');
    section.className = 'match-v117 match-draft-v117';
    section.dataset.matchDraftV117 = '';
    section.matchDraftV117 = draft;
    section.innerHTML = `<h3>Похожее уже ищут</h3><p class="small muted">Подсказка перед публикацией. Она ничего не публикует и не расходует лимит.</p>${groups.map(g => groupCard(g, true)).join('')}${wishes.length ? `<p class="small muted">Похожие желания других покупателей:</p>${wishes.map(w => wishCard(w, true)).join('')}` : ''}<div class="match-actions-v117 match-main-actions-v117"><button class="btn ghost" type="button" data-match-crowd-draft-v117>Создать совместную покупку вместо желания</button><button class="btn ghost" type="button" data-match-separate-v117>Продолжить с отдельным желанием</button></div><p class="small muted">Никто не объединяется автоматически. После публикации желания можно создать группу на его основе и пригласить авторов похожих желаний — каждый решает сам.</p>`;
    (box.querySelector('.preview-actions-v42') || box.lastElementChild).before(section);
  }
  if (typeof submitRequestEditor === 'function') {
    const base = submitRequestEditor;
    submitRequestEditor = async function (event) {
      const result = await base.apply(this, arguments);
      try {
        const preview = typeof wishPreviewV42 !== 'undefined' ? wishPreviewV42 : null;
        if (
          user &&
          preview?.form === event?.target &&
          preview.box &&
          !preview.box.querySelector('[data-match-draft-v117]')
        )
          void suggestDraft(event.target, preview);
      } catch (e) {
        reportError('caught_error', 'match-v117', 'suggestDraft', e);
      }
      return result;
    };
  }
  /* ГИММИ 159 (AUDIT-023): подписчик хука вместо обёртки showRequest. */
  gimmiCore.hooks.on(
    'request:shown',
    ({ id }) => {
      for (const delay of [0, 340, 920])
        setTimeout(() => {
          decorateWish(id).catch(() => {});
        }, delay);
    },
    { order: 140, module: 'match-v117' }
  );
  let lastUser = null;
  /* Аудит, п. 090: смена аккаунта — по событию gimmi:account вместо опроса раз в 1,5 с. */
  document.addEventListener('gimmi:account', () => {
    const now = typeof user !== 'undefined' && user ? user.id : null;
    if (now !== lastUser) {
      lastUser = now;
      cache.clear();
    }
  });
  window.gimiMatchV117 = { loadWish, decorateWish };
})();
