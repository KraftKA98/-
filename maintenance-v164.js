/* Сервер запрещает запись независимо от полосы. Черновики не стираем. */
(function () {
  'use strict';
  const MINUTE = 60000, POLL = 5 * MINUTE;
  let active = false, running = null, started = false, timer, last = null, lastAt = null;
  let pendingForce = false, faultGeneration = 0;
  function syncControl() {
    for (const el of document.querySelectorAll('[data-maintenance-control]')) {
      el.hidden = !active;
      if (!active) { el.textContent = ''; continue; }
      const due = last?.until_at && new Date(last.until_at);
      const overdue = last?.overdue || (due && Number.isFinite(due.getTime()) && due < Date.now());
      el.textContent = overdue
        ? 'Идут работы. Плановый срок истёк; запись по-прежнему закрыта. Проверь готовность и заверши работы вручную в разделе «Функции».'
        : 'Идут работы. Запись закрыта до завершения вручную' + (due && Number.isFinite(due.getTime()) ? '. Плановый срок: '+gimmiCore.clock(due) : '') + '.';
    }
  }
  /* MIG-019: сервер сообщил новый адрес — сайт переехал насовсем. Чужую схему и мусор не открываем. */
  function newHome(value) {
    try { const at = new URL(value); return at.protocol === 'https:' && !at.username ? at : null; } catch { return null; /* ignore: адреса нет */ }
  }
  function show(status) {
    last = status;
    active = !!status?.enabled;
    syncControl();
    let banner = document.getElementById('gimmi-maintenance-banner');
    if (!active) { banner?.remove(); return; }
    if (!banner) {
      banner=document.createElement('div');
      banner.id='gimmi-maintenance-banner'; banner.className='notice';
      banner.setAttribute('role','status');
      document.body.insertBefore(banner,document.body.firstChild);
    }
    const home = newHome(status.moved_to);
    if (home) {
      banner.innerHTML = gimmiCore.html`<b>ГИММИ переехал.</b> Аккаунт и желания — на новом адресе, здесь публиковать уже нельзя.<br><a class="btn g-btn" href="${home.href}" rel="noopener">Открыть ГИММИ</a>`;
      return;
    }
    const time = status.until_at && new Date(status.until_at);
    const until = time && Number.isFinite(time.getTime()) && !status.overdue && time > Date.now()
      ? ' до '+gimmiCore.clock(time) : '';
    banner.textContent='Идут работы'+until+'. Смотреть можно, публиковать — чуть позже. Черновики сохраняются.';
  }
  async function refresh(first, force = false) {
    if (typeof db === 'undefined' || !db) return last;
    if (running) { if (force) pendingForce = true; return running; }
    if (!first && !force && lastAt !== null && Date.now() - lastAt < MINUTE) return last;
    const generation = faultGeneration;
    running = (async () => {
      try {
        const {data,error}=await (first || db.rpc('gimmi_maintenance_status'));
        if(error) { gimmiCore.report('maintenance_status','maintenance',error); return last; }
        if(data && generation === faultGeneration) { lastAt = Date.now(); show(data); }
      } catch (error) { gimmiCore.report('maintenance_status','maintenance',error); }
      return last;
    })();
    try { return await running; }
    finally {
      running = null;
      if (pendingForce) { pendingForce = false; void refresh(null, true); }
    }
  }
  function start(first) {
    if(started) return;
    started=true;
    void refresh(first);
    const tick = async () => {
      if (!document.hidden) await refresh();
      syncControl(); // Срок может истечь, даже если сеть недоступна.
      clearTimeout(timer);
      timer=setTimeout(tick,POLL);
    };
    timer=setTimeout(tick,POLL);
    window.addEventListener('pageshow', event => { if(event.persisted){ clearTimeout(timer); void tick(); } });
    window.addEventListener('focus', () => { syncControl(); void refresh(); });
    document.addEventListener('gimmi:data-error', e=> {
      if(e.detail?.kind!=='maintenance') return;
      // Такой отказ уже подтвердил сервер. Полоса не ждёт завершения нового запроса.
      if (!active) { faultGeneration++; show({enabled:true}); void refresh(null, true); }
      else void refresh();
    });
    window.addEventListener('pagehide',()=>clearTimeout(timer));
  }
  function bindControl(root) {
    if(root?.isConnected) { syncControl(); void refresh(); }
  }
  async function adminCard(manage, when) {
    const s=await refresh();
    if (!s) return '';
    const description=s.enabled ? 'Запись остановлена до завершения вручную. Плановый срок: '+when(s.until_at)
      : 'Сайт работает в обычном режиме.';
    const overdue=s.overdue || (s.enabled && s.until_at && new Date(s.until_at) < Date.now()) ? '<p role="alert" class="c156-chip err">Плановый срок истёк. Проверь готовность и заверши работы вручную.</p>' : '';
    const duration=!s.enabled && manage
      ? '<label class="small">Плановый срок (мин)<input class="field" type="number" min="1" max="1440" step="1" value="30" data-maintenance-minutes></label>' : '';
    const label=s.enabled ? 'Завершить работы и разрешить запись' : 'Остановить публикацию и фоновые задачи';
    const button=manage ? `<button type="button" class="btn" data-c156-act="maintenance" data-on="${s.enabled ? 1 : 0}">${label}</button>` : '';
    /* Поле — только когда сервер его знает: до миграции прежний вид. */
    const address=manage && s.enabled && 'moved_to' in s
      ? gimmiCore.html`<label class="small">Новый адрес, если сайт переехал<input class="field" type="url" maxlength="200" placeholder="https://" value="${s.moved_to || ''}" data-maintenance-address></label>
        <p class="small muted">Посетители увидят «ГИММИ переехал» и кнопку. Пусто — обычная полоса. После завершения работ адрес стирается.</p>
        <button type="button" class="btn ghost" data-c156-act="maintenance" data-address="1">Сохранить адрес</button>` : '';
    return `<section class="c156-card"><h3>Идут работы</h3><p class="small">${description}</p>${overdue}${duration}${button}${address}</section>`;
  }
  async function saveAddress(a,say,reload) {
    const value=a.closest('section')?.querySelector('[data-maintenance-address]')?.value.trim() || '', home=newHome(value);
    if(value && !home) return say('Нужен адрес вида https://gimmi.ru');
    a.disabled=true;
    try {
      if(home && !await gimmiCore.ask({title:'Отправить всех на '+home.host+'?',text:'Каждый посетитель этого сайта увидит «ГИММИ переехал» и кнопку на '+home.href+'. Проверь адрес по буквам.',input:false,ok:'Показать адрес',cancel:'Отмена'})) return;
      const {data,error}=await db.rpc('gimmi_maintenance_address',{p_url:home ? home.href : ''});
      if(error) throw error;
      faultGeneration++; lastAt=Date.now(); show(data);
      say(home ? 'Новый адрес показан' : 'Адрес убран');
      reload();
    } catch(error) { say(gimmiCore.humanError(error)); }
    finally { a.disabled=false; }
  }
  async function adminAct(a,say,reload) {
    if(a.dataset.address) return saveAddress(a,say,reload);
    const next=a.dataset.on!=='1';
    const minutes=Number(a.closest('section')?.querySelector('[data-maintenance-minutes]')?.value);
    if(next && (!Number.isInteger(minutes)||minutes<1||minutes>1440)) return say('Укажи от 1 до 1440 минут');
    const until=next ? new Date(Date.now()+minutes*MINUTE).toISOString() : null;
    a.disabled=true;
    const actor = typeof user !== 'undefined' ? user?.id : null;
    try {
      if (next && !await gimmiCore.ask({title:'Остановить публикацию и фоновые задачи?',text:'Сайт останется доступен для чтения, но новые записи и фоновые задачи остановятся. Плановый срок: '+gimmiCore.clock(new Date(until))+'. Запись откроется только после завершения работ вручную.',input:false,ok:'Остановить',cancel:'Отмена',danger:true})) return;
      if(!a.isConnected || (typeof user !== 'undefined' && user?.id !== actor)) return;
      if(next && new Date(until) <= Date.now()) return say('Срок уже истёк. Укажи его снова.');
      const {data,error}=await db.rpc('gimmi_maintenance_admin',{p_enabled:next,p_until:until});
      if(error) throw error;
      // Подтверждённое сервером изменение сразу отражаем; ответ прежнего запроса больше не актуален.
      if(data) { faultGeneration++; lastAt=Date.now(); show(data); }
      else await refresh(null,true);
      if (Array.isArray(data?.failed_jobs) && data.failed_jobs.length) return say('Не удалось включить задачи: '+data.failed_jobs.join(', ')+'. Проверь расписание и повтори завершение работ.');
      say('Режим работ сохранён');
      reload();
    } catch(error) {
      say(error?.message||'Не удалось сохранить');
    } finally { a.disabled=false; }
  }
  window.gimmiMaintenanceV164={start,refresh,adminCard,adminAct,bindControl,isActive:()=>active};
})();
