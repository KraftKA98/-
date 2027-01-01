// ГИММИ 158 (AUDIT-3, партия 3): исправления сценариев без новых обёрток глобальных функций.
(() => {
  // AUDIT-029: «Опубликовать отзыв» включается только после выбора оценки.
  document.addEventListener('change', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.name !== 'rating') return;
    const form = input.closest('[data-review-v158]');
    const button = form?.querySelector('[type=submit]');
    if (button && !form.dataset.reviewImpactPending) button.disabled = false;
  });
})();

// AUDIT-033: на карточке предложения две равные кнопки — «Написать» (переписка до выбора) и «Выбрать продавца».
gimmiCore.actions.on('offer-write-v158', el => {
  try {
    if (typeof openChat === 'function') openChat(el.dataset.offer);
  } catch (e) {
    gimmiCore.report('offer-write', 'fixes-v158', e);
  }
});

/* 164.3.62 (аудит, п. 070): «Рамка желания» после публикации — ленивый publish-frame-v164.js (там и счётчик:
   полный показ — первые три публикации). При выключенных анимациях модуль даже не загружается. */
gimmiCore.hooks.on('request:published', ({ request } = {}) => {
  if (document.documentElement.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches)
    return;
  gimmiCore
    .lazy('publish-frame-v164.js', () => window.gimmiPublishFrameV164)
    .then(play => play(request))
    .catch(e => gimmiCore.report('publish_frame', 'fixes-v158', e));
});

/* 164.3.63 (аудит, п. 069): «карточка → желание». Окно желания вырастает из нажатой карточки (0,32 с, только
   transform и opacity), а не выезжает снизу как новая страница. Нажатие запоминаем на pointerdown (перехватывать клик
   и переопределять showRequest не нужно), сам переход — подписчик request:shown. С клавиатуры, из ссылки или
   при выключенных анимациях — прежний вид. */
(() => {
  let from = null;
  document.addEventListener(
    'pointerdown',
    e => {
      const card = e.target.closest?.('.g-wish');
      const id = card && (card.dataset.wishId || card.dataset.earlyWishV157);
      from = id ? { id, box: card.getBoundingClientRect(), at: performance.now() } : null;
    },
    { capture: true, passive: true }
  );
  gimmiCore.hooks.on('request:shown', ({ id } = {}) => {
    const f = from;
    from = null;
    if (!f || f.id !== id || performance.now() - f.at > 1500) return;
    if (document.documentElement.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    // 164.3.64 (п. 064): размер окна читаем в ближайшем кадре, а не внутри нажатия — раскладка считается один раз
    // вместе со всем содержимым окна. Кадр между нажатием и этим вызовом не рисуется.
    requestAnimationFrame(() => {
      const sheet = document.querySelector('.overlay.show .modal');
      if (!sheet?.animate) return;
      for (const a of sheet.getAnimations()) if (a.animationName) a.cancel(); // прежний выезд снизу (sheet-v64)
      const to = sheet.getBoundingClientRect();
      if (!to.width) return;
      const k = Math.min(1, f.box.width / to.width);
      // Только transform и opacity — переход идёт в потоке компоновки и не ждёт отрисовки содержимого окна.
      // Масштаб — от центра окна, поэтому сдвиг пересчитан так, чтобы левый верхний угол совпал с карточкой.
      const dx = f.box.left - to.left - (to.width / 2) * (1 - k),
        dy = f.box.top - to.top - (to.height / 2) * (1 - k);
      const run = sheet.animate(
        [
          { transform: `translate(${dx}px,${dy}px) scale(${k})`, opacity: 0.4 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)', id: 'wish-morph-v164' }
      );
      // Размытие фона под движущимся окном пересчитывается каждый кадр: на время перехода выключено, затемнение остаётся.
      // 164.3.87 (п. 064, 069): выключаем и у стекла под окном — шапки, нижнего меню, поля «Хочу» и подписей на первом
      // экране (замер при замедлении ×4, телефонная ширина: 41 → 48 кадров/с).
      const glass = [sheet.closest('.overlay'), ...document.querySelectorAll('header,.bottom,.wishbar-v64,.fc-v64')];
      const blur = v => {
        for (const el of glass)
          for (const k of ['backdrop-filter', '-webkit-backdrop-filter'])
            v ? el.style.setProperty(k, v) : el.style.removeProperty(k);
      };
      blur('none');
      run.onfinish = run.oncancel = () => blur('');
    });
  });
})();

// AUDIT-083: после публикации — поле «Хочу» пустое, в окне желания блок «Что дальше» с тремя действиями.
gimmiCore.hooks.on('request:published', async ({ id, request, held: told = null }) => {
  try {
    const same = gimmiCore.same(); // п. 715
    // Скрыто ли желание до проверки, знает только сервер: его ответ на публикацию (told) или строка из общего обновления
    // (164.3.82, п. 114); отдельный запрос — только если нет ни того, ни другого.
    const row = requests.find(r => r.id === id);
    let held = told ?? row?.is_hidden === true;
    if (told === null && (!row || row === request))
      try {
        const { data } = await db.from('requests').select('is_hidden').eq('id', id).maybeSingle();
        held = data?.is_hidden === true;
      } catch (e) {
        gimmiCore.report('published-held', 'fixes-v158', e);
      }
    const input = document.getElementById('wishInputV64');
    if (input) {
      input.value = '';
      input.dispatchEvent(new Event('input')); // аудит 119, п. 823: «Распознали…» под полем уходит вместе с текстом
    }
    const modalBox = document.getElementById('modal');
    if (!modalBox || !same() || modalBox.querySelector('[data-published-v158]')) return;
    const box = document.createElement('section');
    box.className = 'published-v158';
    box.dataset.publishedV158 = '';
    box.setAttribute('role', 'status');
    /* п. 748: карточка — сразу под заголовком; раскладка страницы её не переносит (wish-desktop-v157.js) */
    const put = node => {
      const head = modalBox.querySelector(':scope > .modalhead');
      head ? head.after(node) : modalBox.prepend(node);
    };
    const pushAsk =
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default' &&
      typeof gimiPushOfferV67 === 'function';
    // Желание, отправленное на проверку модератору, продавцы пока не видят — и звать их рано.
    if (held) {
      box.innerHTML = gimmiCore.html`<strong>Желание сохранено и ждёт проверки</strong>
      <p class="small muted">Продавцы увидят его после проверки модератором — обычно до суток. Мы пришлём уведомление.</p>
      <div class="published-acts-v158"><button type="button" class="btn ghost" data-action="published-close-v158">Понятно</button></div>`;
      put(box);
      return;
    }
    // Новый аудит, п. 511: заголовок не обещает продавцов — сколько их узнает о желании, ниже скажет reach-v164.js.
    box.innerHTML = gimmiCore.html`<strong>Желание опубликовано</strong>
      <p class="small muted">Оно в каталоге. Предложения придут сюда и в «Уведомления». Сравнить их и написать продавцу можно в этом окне.</p>
      <div class="published-acts-v158">${pushAsk ? gimmiCore.html`<button type="button" class="btn" data-action="published-push-v158">Включить уведомления</button>` : ''}<button type="button" class="btn ghost" data-action="published-share-v158" data-id="${id}">Поделиться</button><button type="button" class="btn ghost" data-action="invite-seller-v158" data-id="${id}">Позвать продавца</button><button type="button" class="btn ghost" data-action="published-close-v158">Понятно</button></div>`;
    put(box);
  } catch (e) {
    gimmiCore.report('published', 'fixes-v158', e);
  }
});
gimmiCore.actions.on('published-push-v158', el => {
  try {
    gimiPushOfferV67();
    el.closest('[data-published-v158]')?.remove();
  } catch (e) {
    gimmiCore.report('published-push', 'fixes-v158', e);
  }
});
gimmiCore.actions.on('published-share-v158', el => {
  try {
    shareWish(el.dataset.id);
  } catch (e) {
    gimmiCore.report('published-share', 'fixes-v158', e);
  }
});
gimmiCore.actions.on('published-close-v158', el => el.closest('[data-published-v158]')?.remove());

// ГИММИ 158 (AUDIT-3, партия 7)
// AUDIT-139: ярлыки установленного приложения — «Новое желание» (./?go=wish) и «Чаты» (./?go=chats).
// ГИММИ 164: прямая ссылка на каталог — ./?go=catalog.
window.addEventListener('load', () => {
  try {
    const params = new URLSearchParams(location.search),
      go = params.get('go');
    if (!['wish', 'chats', 'catalog', 'share'].includes(go)) return;
    params.delete('go');
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    if (typeof navigate !== 'function') return;
    /* Новый аудит, п. 401: раздел из адреса открывает и route-v164.js; повторный переход закрыл бы окно, открытое по тому же адресу. */
    if (go === 'chats' || go === 'catalog') {
      // Аудит 164.3.136, UX-018: гостю «Чаты» открывают вход, а после него — список; переход на пустой раздел закрыл бы окно входа.
      if (go === 'chats' && !(typeof user !== 'undefined' && user)) return;
      if (mode !== (go === 'chats' ? 'inbox' : go)) navigate(go === 'chats' ? 'inbox' : go);
      return;
    }
    navigate('home');
    if (go === 'share') {
      // 164.3.77 (аудит, п. 063): «Поделиться → ГИММИ» — фото и подпись ждут в памяти устройства.
      lazyScriptV138('share-in-v164.js')
        .then(() => gimmiShareIn())
        .catch(e => gimmiCore.report('share-in', 'fixes-v158', e));
      return;
    }
    const input = document.getElementById('wishInputV64');
    input?.scrollIntoView({ block: 'center' });
    input?.focus({ preventScroll: true });
  } catch (e) {
    gimmiCore.report('shortcut', 'fixes-v158', e);
  }
});

// AUDIT-107: «Позвать продавца» — знакомому продавцу уходит ссылка на желание (без личных данных в адресе).
// 164.3.79 (аудит, п. 256): у приглашения свой код. По нему автор видит, открыли ли ссылку и ответили ли; кто открыл — не хранится.
const inviteCodeV164 = () => {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), x => abc[x % 36]).join('');
};
gimmiCore.actions.on('invite-seller-v158', async el => {
  const id = el.dataset.id;
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return;
  const code = inviteCodeV164(),
    wish = requests.find(r => r.id === id),
    link = new URL('./open/invite/', location.href); // п. 613: своё превью «У тебя есть такое?»
  link.search = new URLSearchParams({ wish: id, invite: code });
  const text = `Ищу${wish ? ': ' + wish.title : ' это'}. Если у тебя есть — предложи свою цену и условия:`;
  const note = async action => {
    const { error } = await db.rpc('gimmi_invite', { p_action: action, p_request: id, p_code: code });
    if (error) return gimmiCore.report('invite-' + action, 'fixes-v158', error);
    window.dispatchEvent(new CustomEvent('gimmi:invited'));
  };
  // Код записываем сразу, не дожидаясь ответа: окно «Поделиться» браузер открывает только прямо по нажатию.
  const saved = note('create');
  try {
    if (navigator.share) await navigator.share({ title: 'Предложи цену в ГИММИ', text, url: link.href });
    else {
      await navigator.clipboard.writeText(text + ' ' + link.href);
      toast('Приглашение скопировано — отправь его продавцу');
    }
  } catch (e) {
    await saved;
    await note('drop'); // ссылка никуда не ушла
    if (e?.name !== 'AbortError') gimmiCore.report('invite-seller', 'fixes-v158', e);
  }
});

// 164.3.79 (п. 256): после завершённой сделки — рассказать, как получилось купить. Название товара и имена не добавляются.
gimmiCore.actions.on('share-bought-v164', async () => {
  const link = new URL('./?utm_source=share&utm_medium=bought', location.href).href,
    text = 'Купил через ГИММИ: написал, что ищу и за сколько, — продавцы сами прислали предложения.';
  try {
    if (navigator.share) await navigator.share({ title: 'ГИММИ', text, url: link });
    else {
      await navigator.clipboard.writeText(text + ' ' + link);
      toast('Текст со ссылкой скопирован');
    }
  } catch (e) {
    if (e?.name !== 'AbortError') gimmiCore.report('share-bought', 'fixes-v158', e);
  }
});

// Продавец пришёл по приглашению: отметка «открыта», подсказка над желанием, а после отправки предложения — «ответил».
const INVITED_V164 = 'gimmi_invited_v164';
let inviteMemoV164 = null; // хранилище недоступно — помним до закрытия вкладки
const invitedV164 = () => {
  try {
    const v = JSON.parse(localStorage.getItem(INVITED_V164) || 'null');
    return v && Date.now() - v.at < 7 * 864e5 ? v : null; // регистрация может занять не один заход
  } catch {
    return inviteMemoV164;
  }
};
const markInviteV164 = async v => {
  const { error } = await db.rpc('gimmi_invite_open', { p_code: v.code });
  if (error) gimmiCore.report('invite-open', 'fixes-v158', error);
};
window.addEventListener('load', () => {
  const params = new URLSearchParams(location.search),
    code = params.get('invite');
  if (code === null) return;
  params.delete('invite');
  history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
});
(() => {
  const params = new URLSearchParams(location.search),
    id = params.get('wish'),
    code = params.get('invite');
  if (!/^[0-9a-f-]{36}$/i.test(id || '') || !/^[a-z0-9]{12}$/.test(code || '')) return;
  const invite = { id, code, at: Date.now() };
  try {
    localStorage.setItem(INVITED_V164, JSON.stringify(invite));
  } catch {
    inviteMemoV164 = invite;
  }
})();
// Новый аудит, п. 510: «Знаю, где купить» и «Люди подсказали» на странице желания — файл по требованию tips-v164.js.
gimmiCore.hooks.on('request:shown', ctx => void gimmiCore.lazy('tips-v164.js', () => window.gimmiTips).then(t => t.show(ctx), e => gimmiCore.report('tips', 'tips-v164', e)), { order: 190, module: 'tips-v164' });
// Новый аудит, п. 520: метка «Берёт постоянно» на карточке (место — в wish-card-v164.js) и строка на странице желания.
{
  let work, map = {};
  // Пока переключатель выключен, лишнего запроса нет: список переключателей страница и так читает один раз.
  const load = () => (work ||= (async () => {
    if (!(await window.gimmiV156?.loadFlags())?.has('standing_wishes')) return void (work = null);
    const { data, error } = await db.rpc('gimmi_standing_marks');
    if (error) gimmiCore.report('standing', 'standing-v164', error);
    map = data || {};
    gimmiCard.paint();
  })());
  gimmiCard.from('standing', id => map[id] != null && `<span class="chip" data-standing>Берёт постоянно${map[id] ? ' · ' + gimmiCore.plural(map[id], 'покупка', 'покупки', 'покупок') : ''}</span>`);
  gimmiCore.hooks.on('catalog:after', load);
  gimmiCore.hooks.on('standing:changed', () => { work = null; void load(); });
  gimmiCore.hooks.on('request:shown', ctx => ctx.request && ctx.request.buyer_id !== user?.id && void load().then(() => map[ctx.id] != null && gimmiCore.lazy('standing-v164.js', () => window.gimmiStanding).then(s => s.show(ctx, map[ctx.id]))));
}
let inviteSeenV164 = '';
gimmiCore.hooks.on('request:shown', ({ id }) => {
  const v = invitedV164(),
    wish = v?.id === id && requests.find(r => r.id === id),
    box = document.getElementById('modal');
  if (!wish || !box || wish.status !== 'open' || (user && wish.buyer_id === user.id)) return;
  if (inviteSeenV164 !== v.code) {
    inviteSeenV164 = v.code;
    void markInviteV164(v);
  }
  if (
    box.querySelector('[data-invited-v164]') ||
    (user && offers.some(o => o.request_id === id && o.seller_id === user.id))
  )
    return;
  const note = document.createElement('section');
  note.className = 'published-v158';
  note.dataset.invitedV164 = '';
  note.innerHTML = gimmiCore.html`<strong>Тебя позвали ответить на это желание</strong>
    <p class="small muted">Назови свою цену и условия — покупатель сразу их увидит и сможет написать.</p>
    <div class="published-acts-v158"><button type="button" class="btn" data-action="invited-offer-v164" data-id="${id}">Предложить цену</button></div>`;
  box.prepend(note);
});
gimmiCore.actions.on('invited-offer-v164', el => openOffer(el.dataset.id));
gimmiCore.hooks.on('offer:sent', async ({ requestId }) => {
  const v = invitedV164();
  if (v?.id !== requestId) return;
  await markInviteV164(v);
  if (inviteMemoV164) inviteMemoV164 = null;
  else localStorage.removeItem(INVITED_V164);
});

// ГИММИ 158 (AUDIT-035): «Пожаловаться» в меню чата и у сообщения собеседника; форма подгружается по нажатию.
for (const name of ['report-chat-v158', 'report-message-v158']) {
  gimmiCore.actions.on(name, el =>
    lazyScriptV138('reports-v158.js')
      .then(() => window.gimmiReportsV158.open(el.dataset.kind, el.dataset.id, el))
      .catch(e => {
        gimmiCore.report(name, 'fixes-v158', e);
        toast('Не удалось открыть жалобу. Проверь связь');
      })
  );
}
gimmiCore.actions.on('report-cancel-v158', el => el.closest('[data-report-v158]')?.remove());
gimmiCore.actions.on('report-block-v158', el => window.gimmiReportsV158?.block(el));
// AUDIT-086: у модератора «Модерация» — первая кнопка профиля (одно нажатие вместо четырёх).
gimmiCore.actions.on('go-admin-v158', el => navigate(el.dataset.page || 'admin')); // «Сегодня» — панель владельца (ADM-001)
// AUDIT-088: «Спросить» в строке «Уточни у продавца» — готовый вопрос в переписке по предложению.
gimmiCore.actions.on('offer-ask-v158', el => {
  try {
    if (el.dataset.offer) clarifyOffer(el.dataset.offer);
  } catch (e) {
    gimmiCore.report('offer-ask', 'fixes-v158', e);
  }
});
// 164.3.1 (п. 263): число оповещаемых продавцов — отдельным файлом, после блока «Готово».
gimmiCore.hooks.on(
  'request:published',
  ctx =>
    gimmiCore
      .lazy('reach-v164.js', () => window.gimmiReachV164)
      .then(f => f(ctx))
      .catch(e => gimmiCore.report('reach', 'reach-v164', e)),
  { module: 'reach-v164' }
);
// 164.3.2 (п. 158, 286, 287): «Пожаловаться» на встречу, совместную покупку и отзыв — общая форма жалобы.
/* ГИММИ 164.3.11 (аудит, п. 289): ответы продавца на отзывы — отдельным файлом, только при открытии профиля продавца. */
gimmiCore.hooks.on(
  'seller:shown',
  ctx => {
    if (typeof user !== 'undefined' && user)
      gimmiCore
        .lazy('review-reply-v164.js', () => window.gimmiReviewReplyV164)
        .then(f => f(ctx))
        .catch(e => gimmiCore.report('review-reply', 'review-reply-v164', e));
  },
  { module: 'review-reply-v164' }
);
gimmiCore.actions.on('report-v164', el => {
  try {
    openReport(el.dataset.type, el.dataset.id);
  } catch (e) {
    gimmiCore.report('report', 'fixes-v158', e);
  }
});

/* ГИММИ 164 (аудит, п. 136): после 30 дней без захода сайт просит войти заново. */
(() => {
  const KEY = 'gimmi-active-v164',
    LIMIT = 30 * 86400000;
  const read = () => {
    try {
      return Number(localStorage.getItem(KEY) || 0);
    } catch (e) {
      gimmiCore.report('active-read', 'fixes-v158', e);
      return 0;
    }
  };
  const mark = () => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch (e) {
      gimmiCore.report('active-mark', 'fixes-v158', e);
    }
  };
  const check = () => {
    if (typeof user === 'undefined' || !user) return;
    /* Выходим, только если на этом устройстве есть отметка активности и она старше 30 дней, а вход был тоже давно.
       Нет отметки (первый заход после обновления) — просто ставим её. */
    const seen = read(),
      signed = Date.parse(user.last_sign_in_at || '') || 0,
      now = Date.now();
    mark();
    if (seen && now - seen > LIMIT && now - signed > LIMIT)
      void signOut('local').then(() => toast('Ты не заходил больше 30 дней — войди заново')); // только это устройство: на других человек мог заходить вчера
  };
  document.addEventListener('gimmi:account', check);
  gimmiCore.hooks.on('refresh:done', check, { module: 'active-v164' });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check();
  });
  window.gimmiActiveCheckV164 = check;
})();
/* 164.3.15 (аудит, п. 046): свёрнутые блоки экрана своего желания — «Активность желания», «Купить вместе». */
/* 164.3.23 (аудит, п. 008): у поля файла в оформлении g-file рядом с кнопкой — имя выбранного файла. */
document.addEventListener('change', e => {
  const input = e.target;
  if (!input?.matches?.('.g-file>input[type=file]')) return;
  const out = input.parentElement.querySelector('[data-g-file-name]');
  if (out) out.textContent = [...(input.files || [])].map(f => f.name).join(', ');
});
gimmiCore.actions.on('fold164', el => {
  const box = el.closest('[data-fold-v164]');
  if (!box) return;
  const open = box.dataset.openV164 !== '1';
  if (open) box.dataset.openV164 = '1';
  else delete box.dataset.openV164;
  el.setAttribute('aria-expanded', String(open));
});
// 164.3.86 (аудит, п. 258): табличка с кодом у кассы. Код раздела нужен продавцу и тому, кто открыл ссылку с таблички.
const pointV164 = name =>
  gimmiCore
    .lazy('point-v164.js', () => window.gimmiPoint)
    .then(p => p[name]())
    .catch(e => {
      gimmiCore.report('point', 'fixes-v158', e);
      if (name === 'open') toast('Проверь соединение и открой раздел ещё раз.');
    });
function openPointSigns() {
  return pointV164('open');
}
window.addEventListener('load', () => {
  let kept = false;
  try {
    kept = !!localStorage.getItem('gimmi_point_v164');
  } catch (e) {
    gimmiCore.report('point-kept', 'fixes-v158', e); // хранилище закрыто — остаётся код в адресе
  }
  if (kept || new URLSearchParams(location.search).has('point')) void pointV164('arrive');
});
// 164.3.88 (аудит, пп. 088 и 251): код входа через VK ID и Яндекс ID скачивается, только когда в config.js есть номер приложения.
const socialV164 = (name, arg) => {
  if (!window.HOCHU_CONFIG?.vkAppId && !window.HOCHU_CONFIG?.yandexAppId) return;
  gimmiCore
    .lazy('social-v73.js', () => window.gimmiSocial)
    .then(s => s[name](arg))
    .catch(e => gimmiCore.report('social', 'fixes-v158', e));
};
gimmiCore.hooks.on('auth:opened', ({ form }) => socialV164('mount', form), { order: 94, module: 'social-v73' });
if (/[?&]code=/.test(location.search)) socialV164('resume', location.search);
// П. 997: день решения — только вошедшим, при явно включённом флаге.
gimmiCore.hooks.on('request:shown', async ctx => {
  if (user && ctx.request && (await window.gimmiV156?.loadFlags())?.has('decision_day'))
    void gimmiCore.lazy('decision-day-v164.js', () => window.gimmiDecisionDay).then(s => s.show(ctx), e => gimmiCore.report('decision-day','decision-day-v164',e));
});
