/* Business writes remain fenced on the server. No local drafts erased. */
(function () {
  'use strict';
  let active = false, running = false, started = false, timer;
  function show(status) {
    active = !!status?.enabled;
    let banner = document.getElementById('gimmi-maintenance-banner');
    if (!active) { banner?.remove(); return; }
    if (!banner) {
      banner=document.createElement('div');
      banner.id='gimmi-maintenance-banner'; banner.className='notice';
      banner.setAttribute('role','status');
      document.body.insertBefore(banner,document.body.firstChild);
    }
    const time = status.until_at && new Date(status.until_at);
    const until = time && Number.isFinite(time.getTime()) && !status.overdue
      ? ' до '+time.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}) : '';
    banner.textContent='Идут работы'+until+'. Смотреть можно, публиковать — чуть позже. Черновики сохраняются.';
  }
  async function refresh(first) {
    if (running || typeof db === 'undefined' || !db) return;
    running=true;
    try {
      const {data,error}=await (first || db.rpc('gimmi_maintenance_status'));
      if(!error) show(data);
    } catch (error) { gimmiCore.report('maintenance_status','maintenance',error); }
    finally { running=false; }
  }
  function start(first) {
    if(started) return;
    started=true;
    void refresh(first);
    const tick = async () => {
      if (!document.hidden) await refresh();
      timer=setTimeout(tick,active ? 15000 : 60000);
    };
    timer=setTimeout(tick,60000);
    window.addEventListener('pageshow', event => { if(event.persisted){ clearTimeout(timer); void tick(); } });
    window.addEventListener('focus', () => void refresh());
    document.addEventListener('gimmi:data-error', e=> { if(e.detail?.kind==='maintenance') void refresh(); });
    window.addEventListener('pagehide',()=>clearTimeout(timer));
  }
  async function adminCard(manage, when) {
    const {data:s,error}=await db.rpc('gimmi_maintenance_status');
    if (error || !s) return '';
    const description=s.enabled ? 'Запись остановлена до завершения вручную. Плановый срок: '+when(s.until_at)
      : 'Сайт работает в обычном режиме.';
    const overdue=s.overdue ? '<p role="alert" class="c156-chip err">Плановый срок истёк. Проверь готовность и заверши работы вручную.</p>' : '';
    const duration=!s.enabled && manage
      ? '<label class="small">Плановый срок (мин)<input class="field" type="number" min="1" max="1440" step="1" value="30" data-maintenance-minutes></label>' : '';
    const label=s.enabled ? 'Завершить работы и разрешить запись' : 'Остановить публикацию и фоновые задачи';
    const button=manage ? `<button type="button" class="btn" data-c156-act="maintenance" data-on="${s.enabled ? 1 : 0}">${label}</button>` : '';
    return `<section class="c156-card"><h3>Идут работы</h3><p class="small">${description}</p>${overdue}${duration}${button}</section>`;
  }
  async function adminAct(a,say,reload) {
    const next=a.dataset.on!=='1';
    const minutes=Number(a.closest('section')?.querySelector('[data-maintenance-minutes]')?.value);
    if(next && (!Number.isInteger(minutes)||minutes<1||minutes>1440)) return say('Укажи от 1 до 1440 минут');
    const until=next ? new Date(Date.now()+minutes*60000).toISOString() : null;
    a.disabled=true;
    try {
      const {error}=await db.rpc('gimmi_maintenance_admin',{p_enabled:next,p_until:until});
      if(error) throw error;
      await refresh();
      say('Режим работ сохранён');
      reload();
    } catch(error) {
      a.disabled=false;
      say(error?.message||'Не удалось сохранить');
    }
  }
  window.gimmiMaintenanceV164={start,refresh,adminCard,adminAct,isActive:()=>active};
})();
