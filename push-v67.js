/* Гимми 67 — уведомления на устройство. Подписка хранится на сервере и привязана к аккаунту.
   Новый аудит, п. 522: здесь только то, что нужно всегда, — привязка устройства при входе и отвязка при выходе.
   Окно настроек, «Проверить» и предложение после публикации — в push-ui-v164.js: он грузится по требованию. */
(() => {
  const VAPID_PUBLIC = 'BFiF8Krb3vtmPlPanpvZRKiMfxV4LklDEI_34SohbNyPR2hiZy-CegNY8ZxJJuzwh_qopVCbEm6wpQmAS9lW44o';
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
  const keyBytes = () => {
    const pad = '='.repeat((4 - (VAPID_PUBLIC.length % 4)) % 4),
      raw = atob((VAPID_PUBLIC + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, ch => ch.charCodeAt(0));
  };
  const call = async (action, data = {}) => {
    const { data: result, error } = await db.rpc('gimi_push_v67', { p_action: action, p_data: data });
    if (error) throw error;
    return result;
  };
  const payload = sub => {
    const json = sub.toJSON();
    return {
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      user_agent: navigator.userAgent.slice(0, 300)
    };
  };
  const ready = () =>
    Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Служебный скрипт сайта ещё не готов. Обнови страницу.')), 4000)
      )
    ]);
  const current = async () => (await ready()).pushManager.getSubscription();
  const subscribe = async () =>
    (await ready()).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes() });
  const report = e => gimmiCore.report('push', 'push-v67', e);

  /* Чьи уведомления включены на этом устройстве: хвост id аккаунта («-» — ничьи). Остаётся после выхода,
     чтобы тому же человеку после входа вернуть уведомления, а другому — не включать их без спроса. */
  const MARK = 'gimmi-push-device';
  const me = () => (typeof user !== 'undefined' && user ? String(user.id).slice(-8) : '');
  const owner = () => {
    try {
      return localStorage.getItem(MARK) || '';
    } catch {
      return '';
    }
  };
  const mark = value => {
    try {
      if (value) localStorage.setItem(MARK, value);
      else localStorage.removeItem(MARK);
    } catch (e) {
      report(e);
    }
  };
  /* п. 530: служебный сценарий сам сообщит серверу новый адрес, если браузер его сменит, — для этого ему нужны
     прежний адрес и ключ подписки. Лежат в отдельном кэше устройства, после выхода и отключения стираются. */
  const keep = async sub => {
    if (!window.caches) return;
    const cache = await caches.open('gimmi-push'),
      cfg = window.HOCHU_CONFIG || {};
    if (!sub) return void (await cache.delete('./push-state'));
    const p = payload(sub);
    await cache.put(
      './push-state',
      new Response(JSON.stringify({ api: String(cfg.supabaseUrl || '').replace(/\/$/, ''), key: cfg.supabaseKey, endpoint: p.endpoint, auth: p.auth, vapid: VAPID_PUBLIC }))
    );
  };
  const bind = async sub => {
    await call('subscribe', payload(sub));
    mark(me());
    keep(sub).catch(report);
  };
  /* Убрать привязку на сервере без входа: доказательство — ключ подписки, его знает только этот браузер. */
  const drop = async sub => {
    const p = payload(sub);
    const { error } = await db.rpc('gimmi_push_device', { p_endpoint: p.endpoint, p_proof: p.auth });
    if (error) throw error;
  };

  /* Проверка при входе — один раз на вход; после отказа сервера не повторяем (раньше был опрос раз в 5 секунд). */
  let checked = '';
  async function check() {
    const who = me();
    if (!who || checked === who || !supported || Notification.permission !== 'granted') return;
    checked = who;
    try {
      const mine = owner() === who,
        sub = await current();
      if (mine) return void (await bind(sub || (await subscribe())));
      if (!sub || owner() === '-') return;
      /* Устройство включали до появления отметки: спрашиваем сервер, чьё оно. */
      if (!owner() && (await call('status', { endpoint: sub.endpoint })).this_device) return void (mark(who), keep(sub).catch(report));
      /* Уведомления здесь включал другой человек: его привязку убираем, новому сами не включаем. */
      await drop(sub);
      mark('-');
    } catch (e) {
      report(e);
    }
  }

  /* Выход: устройство перестаёт получать уведомления этого аккаунта. Ждём не дольше 2 секунд — выход не зависит от сети.
     Сервер не ответил — рвём подписку в самом браузере: адрес перестаёт работать, а запись сервер уберёт при первой отправке. */
  let left = 0;
  const pause = (ms, value) => new Promise(resolve => setTimeout(resolve, ms, value));
  async function release() {
    checked = '';
    if (!supported) return;
    const work = (async () => {
      /* Готовности служебного скрипта не ждём (на первом визите она занимает секунды, а выход не должен висеть):
         берём уже записанную регистрацию. Нет её или подписки — отвязывать нечего. */
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg && (await reg.pushManager.getSubscription());
      if (!sub) return;
      keep(null).catch(report);
      const done = await Promise.race([drop(sub).then(() => true, () => false), pause(1500, false)]);
      if (!done) await sub.unsubscribe();
    })().catch(report);
    await Promise.race([work, pause(2000)]);
  }
  gimmiCore.hooks.on('auth:leave', () => {
    left = Date.now();
    return release();
  });
  /* Выход без кнопки (сессию отозвали, удалён аккаунт, вышли в другой вкладке) — то же самое, но уже без входа. */
  document.addEventListener('gimmi:account', event =>
    setTimeout(() => {
      if (event.detail?.signedIn) {
        again();
        return void check().then(repaint);
      }
      repaint();
      const fresh = Date.now() - left < 15000;
      left = 0;
      if (!fresh) void release();
    }, 0)
  );
  void check();

  /* п. 610: рядом со словами «сообщим на телефоне» — кнопка «Включить», если на этом устройстве уведомления
     выключены. Только там, где браузер умеет уведомления (на iPhone — после установки на экран «Домой»). */
  const hints = new Set();
  const here = async () => {
    try {
      return await current();
    } catch {
      return null; /* служебный сценарий не готов — считаем, что подписки нет */
    }
  };
  const hint = async el => {
    const who = me();
    const off = !!who && supported && Notification.permission !== 'denied' && !(owner() === who && (await here()));
    if (el.isConnected)
      el.innerHTML = off ? '<button type="button" class="mini-link" data-action="push-enable">Включить уведомления</button>' : '';
  };
  const repaint = () => hints.forEach(hint);
  window.customElements.define(
    'gimmi-push-hint',
    class extends HTMLElement {
      connectedCallback() {
        hints.add(this);
        hint(this);
      }
      disconnectedCallback() {
        hints.delete(this);
      }
    }
  );

  /* Окно настроек и остальное — по требованию. */
  const ui = (name, ctx) =>
    gimmiCore
      .lazy('push-ui-v164.js', () => gimmiCore.hooks.count('push:ui'))
      .then(() => gimmiCore.hooks.runAsync('push:ui', { name, ...ctx }))
      .catch(report);
  /* MIG-003: после переезда подписка осталась на прежнем адресе — предлагаем включить уведомления здесь (окно спросит один раз). */
  const again = () => window.HOCHU_CONFIG?.moved && me() && void ui('offer', { moved: true });
  again();
  gimmiCore.hooks.on('push:api', box =>
    Object.assign(box, { call, current, subscribe, bind, mark, keep, me, owner, repaint, ios, standalone, supported })
  );
  /* После публикации желания один раз предлагаем включить уведомления: в этот момент понятно, зачем они. */
  window.gimiPushOfferV67 = () => ui('offer');
  gimmiCore.actions.on('push-enable', el => {
    el.disabled = true;
    ui('enable');
  });
  /* п. 485: «Не присылать на телефон» в меню переписки (кнопку ставит chat-head-v157.js). */
  gimmiCore.actions.on('push-mute', el => ui('mute', { el }));

  /* Строка управления — внизу окна «Уведомления», в свёрнутом блоке (AUDIT-084). Рисуется, когда блок раскрыли. */
  gimmiCore.hooks.on('notices:opened', () => {
    const box = document.getElementById('modal');
    if (!user || !box || document.getElementById('pushRowV67')) return;
    box.insertAdjacentHTML(
      'beforeend',
      '<details class="notice-settings-v158" data-action-toggle="push-settings"><summary>Настройки уведомлений</summary><section id="pushRowV67" class="push-row-v67" aria-live="polite"><p class="small muted">Проверяем уведомления на устройстве…</p></section><section id="mailPrefsV157" class="push-row-v67" aria-live="polite"></section></details>'
    );
    /* CL2-BIZ-02: под строкой уведомлений на устройстве — настройки писем на почту. */
    window.gimmiMailV157?.mount(document.getElementById('mailPrefsV157'));
    gimmiCore.hooks.run('notices:settings', { row: document.getElementById('pushRowV67') });
  });
  gimmiCore.actions.on('push-settings', el => {
    if (el.open && !el.dataset.shown) {
      el.dataset.shown = '1';
      ui('row');
    }
  });
})();
