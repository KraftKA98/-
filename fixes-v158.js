// ГИММИ 158 (AUDIT-3, партия 3): исправления сценариев без новых обёрток глобальных функций.
(() => {
  // AUDIT-029: «Опубликовать отзыв» включается только после выбора оценки.
  document.addEventListener('change', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.name !== 'rating') return;
    const form = input.closest('[data-review-v158]');
    const button = form?.querySelector('[type=submit]');
    if (button) button.disabled = false;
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
  if (document.documentElement.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  gimmiCore.lazy('publish-frame-v164.js', () => window.gimmiPublishFrameV164).then(play => play(request)).catch(e => gimmiCore.report('publish_frame', 'fixes-v158', e));
});

/* 164.3.63 (аудит, п. 069): «карточка → желание». Окно желания вырастает из нажатой карточки (0,32 с, только
   transform и opacity), а не выезжает снизу как новая страница. Нажатие запоминаем на pointerdown (перехватывать клик
   и переопределять showRequest не нужно), сам переход — подписчик request:shown. С клавиатуры, из ссылки или
   при выключенных анимациях — прежний вид. */
(() => {
  let from = null;
  document.addEventListener('pointerdown', e => {
    const card = e.target.closest?.('.g-wish');
    const id = card && (card.dataset.wishId || card.dataset.earlyWishV157);
    from = id ? { id, box: card.getBoundingClientRect(), at: performance.now() } : null;
  }, { capture: true, passive: true });
  gimmiCore.hooks.on('request:shown', ({ id } = {}) => {
    const f = from;
    from = null;
    if (!f || f.id !== id || performance.now() - f.at > 1500) return;
    if (document.documentElement.dataset.motionV64 === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
      const dx = f.box.left - to.left - (to.width / 2) * (1 - k), dy = f.box.top - to.top - (to.height / 2) * (1 - k);
      const run = sheet.animate(
        [{ transform: `translate(${dx}px,${dy}px) scale(${k})`, opacity: 0.4 }, { transform: 'none', opacity: 1 }],
        { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)', id: 'wish-morph-v164' }
      );
      // Размытие фона под движущимся окном пересчитывается каждый кадр и съедало больше половины кадров (замер на
      // стенде: 18 → 38 кадров/с на компьютере, 45 → 57 на телефонной ширине) — на время перехода выключено, затемнение остаётся.
      const back = sheet.closest('.overlay').style;
      const blur = v => ['backdrop-filter', '-webkit-backdrop-filter'].forEach(k => (v ? back.setProperty(k, v) : back.removeProperty(k)));
      blur('none');
      run.onfinish = run.oncancel = () => blur('');
    });
  });
})();

// AUDIT-083: после публикации — поле «Хочу» пустое, в окне желания блок «Что дальше» с тремя действиями.
gimmiCore.hooks.on('request:published', async ({ id }) => {
  try {
    // Скрыто ли желание до проверки, знает только сервер: редактор передаёт черновую запись.
    let held = false;
    try {
      const { data } = await db.from('requests').select('is_hidden').eq('id', id).maybeSingle();
      held = data?.is_hidden === true;
    } catch (e) {
      gimmiCore.report('published-held', 'fixes-v158', e);
    }
    const input = document.getElementById('wishInputV64');
    if (input) input.value = '';
    const modalBox = document.getElementById('modal');
    if (!modalBox || modalBox.querySelector('[data-published-v158]')) return;
    const box = document.createElement('section');
    box.className = 'published-v158';
    box.dataset.publishedV158 = '';
    box.setAttribute('role', 'status');
    const pushAsk =
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default' &&
      typeof gimiPushOfferV67 === 'function';
    // Желание, отправленное на проверку модератору, продавцы пока не видят — и звать их рано.
    if (held) {
      box.innerHTML = gimmiCore.html`<strong>Желание сохранено и ждёт проверки</strong>
      <p class="small muted">Продавцы увидят его после проверки модератором — обычно до суток. Мы пришлём уведомление.</p>
      <div class="published-acts-v158"><button type="button" class="btn ghost" data-action="published-close-v158">Понятно</button></div>`;
      modalBox.prepend(box);
      return;
    }
    box.innerHTML = gimmiCore.html`<strong>Готово! Продавцы уже видят твоё желание</strong>
      <p class="small muted">Предложения придут сюда и в «Уведомления». Сравнить их и написать продавцу можно в этом окне.</p>
      <div class="published-acts-v158">${pushAsk ? gimmiCore.html`<button type="button" class="btn" data-action="published-push-v158">Включить уведомления</button>` : ''}<button type="button" class="btn ghost" data-action="published-share-v158" data-id="${id}">Поделиться</button><button type="button" class="btn ghost" data-action="invite-seller-v158" data-id="${id}">Позвать продавца</button><button type="button" class="btn ghost" data-action="published-close-v158">Понятно</button></div>`;
    modalBox.prepend(box);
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

// AUDIT-099: показать или скрыть пароль; ошибка под полем исчезает, как только пароль исправляют.
gimmiCore.actions.on('password-eye-v158', el => {
  const input = el.parentElement?.querySelector('input');
  if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  el.setAttribute('aria-pressed', String(show));
  el.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
});
document.addEventListener('input', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.id !== 'authPasswordV158' || !input.hasAttribute('aria-invalid'))
    return;
  input.removeAttribute('aria-invalid');
  const note = document.getElementById('authErrorV158');
  if (note) note.hidden = true;
});

// ГИММИ 158 (AUDIT-3, партия 7)
// AUDIT-139: ярлыки установленного приложения — «Новое желание» (./?go=wish) и «Чаты» (./?go=chats).
// ГИММИ 164: прямая ссылка на каталог — ./?go=catalog.
window.addEventListener('load', () => {
  try {
    const params = new URLSearchParams(location.search),
      go = params.get('go');
    if (!['wish', 'chats', 'catalog'].includes(go)) return;
    params.delete('go');
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    if (typeof navigate !== 'function') return;
    if (go === 'chats') {
      navigate('inbox');
      return;
    }
    if (go === 'catalog') {
      navigate('catalog');
      return;
    }
    navigate('home');
    const input = document.getElementById('wishInputV64');
    input?.scrollIntoView({ block: 'center' });
    input?.focus({ preventScroll: true });
  } catch (e) {
    gimmiCore.report('shortcut', 'fixes-v158', e);
  }
});

// AUDIT-107: «Позвать продавца» — знакомому продавцу уходит ссылка на желание с приглашением ответить (без личных данных в адресе).
gimmiCore.actions.on('invite-seller-v158', async el => {
  const id = el.dataset.id;
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return;
  const base = new URL('./', location.href);
  base.search = '';
  base.hash = '';
  const link = new URL('wish/' + encodeURIComponent(id) + '/', base).href;
  const text = 'Ищу это в ГИММИ — если у тебя есть, предложи свою цену и условия:';
  try {
    if (navigator.share) await navigator.share({ title: 'Предложи цену в ГИММИ', text, url: link });
    else {
      await navigator.clipboard.writeText(text + ' ' + link);
      toast('Приглашение скопировано — отправь его продавцу');
    }
  } catch (e) {
    if (e?.name !== 'AbortError') gimmiCore.report('invite-seller', 'fixes-v158', e);
  }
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
gimmiCore.actions.on('go-admin-v158', () => navigate('admin'));
// AUDIT-088: «Спросить» в строке «Уточни у продавца» — готовый вопрос в переписке по предложению.
gimmiCore.actions.on('offer-ask-v158', el => {
  try {
    if (el.dataset.offer) clarifyOffer(el.dataset.offer);
  } catch (e) {
    gimmiCore.report('offer-ask', 'fixes-v158', e);
  }
});
// AUDIT-106: экран «Что ты продаёшь и где» — переходы к желаниям и пропуск.
gimmiCore.actions.on('seller-start-skip-v158', () => closeModal());
gimmiCore.actions.on('seller-start-open-v158', el => {
  try {
    showRequest(el.dataset.id);
  } catch (e) {
    gimmiCore.report('seller-start-open', 'fixes-v158', e);
  }
});
gimmiCore.actions.on('seller-start-offer-v158', el => {
  try {
    openOffer(el.dataset.id);
  } catch (e) {
    gimmiCore.report('seller-start-offer', 'fixes-v158', e);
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
      void signOut().then(() => toast('Ты не заходил больше 30 дней — войди заново'));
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
