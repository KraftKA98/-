// ГИММИ 151 (CL-053): раздел админки «Фоновые задачи» (загружается лениво из ops-v151.js).
// Показывает задачи диспетчера gimmi_ops_v151 (статус, последний запуск, длительность, ошибки) и очередь разовых заданий.
// Смотреть может администратор; включать/выключать и «Повторить» — только владелец площадки (проверяет сервер).
(() => {
  if (window.gimmiOpsAdminV151) return;
  const E = s =>
    typeof esc === 'function'
      ? esc(s)
      : String(s ?? '').replace(
          /[&<>"']/g,
          c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
        );
  const say = m => {
    if (typeof toast === 'function') toast(m);
  };
  const st = { data: null, error: '', loading: false, host: null, busy: new Set(), seq: 0, logs: new Map() };

  const css = `
.ops151{display:grid;gap:12px;min-width:0}
.ops151 h2{margin:6px 0 0}
.ops151-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.ops151-pulse{display:flex;gap:10px;align-items:flex-start;padding:14px;border-radius:var(--g-radius-md,14px);border:1px solid var(--line);background:var(--card,#fffdf8);box-shadow:var(--shadow-1,none)}
.ops151-dot{flex:none;width:10px;height:10px;border-radius:50%;margin-top:6px;background:var(--g-sage,#86a58c);box-shadow:0 0 0 4px rgba(134,165,140,.22)}
.ops151-dot.warn{background:var(--g-amber,#c9a25a);box-shadow:0 0 0 4px rgba(201,162,90,.22)}
.ops151-dot.bad{background:#b5543c;box-shadow:0 0 0 4px rgba(181,84,60,.18)}
.ops151-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.ops151-stat{padding:10px 12px;border-radius:var(--g-radius-md,14px);background:var(--moss,#e3ead7);color:var(--forest,#2f4a3a);min-width:0}
.ops151-stat b{display:block;font-size:22px;line-height:1.2}
.ops151-stat span{font-size:13px;opacity:.85}
.ops151-list{display:grid;gap:10px}
.ops151-task{display:grid;gap:6px;padding:14px;border-radius:var(--g-radius-md,14px);border:1px solid var(--line);background:var(--card,#fffdf8);min-width:0;transition:box-shadow .2s var(--ease,ease)}
.ops151-task:hover{box-shadow:var(--shadow-2,0 4px 14px rgba(0,0,0,.06))}
.ops151-task.off{opacity:.78}
.ops151-top{display:flex;gap:8px;align-items:flex-start;justify-content:space-between;min-width:0}
.ops151-title{font-weight:750;overflow-wrap:anywhere;min-width:0}
.ops151-name{font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--muted);overflow-wrap:anywhere}
.ops151-chip{flex:none;font-size:13px;font-weight:750;padding:3px 9px;border-radius:999px;background:var(--moss,#e3ead7);color:var(--forest,#2f4a3a);white-space:nowrap}
.ops151-chip.err{background:#f6e1da;color:#8a3420}
.ops151-chip.warn{background:#f6ecd5;color:var(--g-warn-ink,#6a5526)}
.ops151-chip.off{background:var(--milk-2,#ece8dc);color:var(--muted)}
.ops151-meta{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:13px;color:var(--muted)}
.ops151-err{font-size:13px;padding:8px 10px;border-radius:var(--g-radius-md,14px);background:#fbf1ed;color:#7a2e1c;overflow-wrap:anywhere;white-space:pre-wrap}
.ops151-acts{display:flex;flex-wrap:wrap;gap:8px}
.ops151-acts .btn{min-height:40px;padding:8px 14px}
.ops151-note{font-size:13px;color:var(--muted)}
.ops151 details>summary{cursor:pointer;font-weight:750;padding:6px 0}
.ops151-log{display:grid;gap:4px;font-size:13px;color:var(--muted);margin-top:4px}
.ops151-log div{overflow-wrap:anywhere}
.ops151-skel{height:76px;border-radius:var(--g-radius-md,14px);background:linear-gradient(90deg,var(--milk-2,#ece8dc) 25%,var(--paper,#f4f1e8) 50%,var(--milk-2,#ece8dc) 75%);background-size:200% 100%;animation:ops151s 1.2s linear infinite}
@keyframes ops151s{to{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.ops151-skel{animation:none}.ops151-task{transition:none}}
`;
  gimmiCore.style('ops151css', css); // AUDIT-039: в слой legacy

  async function rpc(action, data) {
    const r = await db.rpc('gimmi_ops_admin_v151', { p_action: action, p_data: data || {} });
    if (r.error) throw r.error;
    return r.data;
  }
  const ago = iso => {
    if (!iso) return '—';
    const s = Math.round((Date.now() - Date.parse(iso)) / 1000),
      a = Math.abs(s),
      fut = s < 0;
    const t =
      a < 45
        ? 'меньше минуты'
        : a < 3600
          ? Math.round(a / 60) + ' мин'
          : a < 86400
            ? Math.round(a / 3600) + ' ч'
            : Math.round(a / 86400) + ' дн';
    return fut ? 'через ' + t : t + ' назад';
  };
  const when = iso =>
    iso
      ? new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
      : '—';
  const every = s => {
    s = Number(s) || 0;
    if (s === 60) return 'каждую минуту';
    if (s < 3600) return s % 60 ? `каждые ${s} с` : `каждые ${s / 60} мин`;
    if (s === 3600) return 'каждый час';
    if (s < 86400) return `каждые ${Math.round(s / 360) / 10} ч`;
    if (s === 86400) return 'раз в сутки';
    return `каждые ${Math.round(s / 8640) / 10} дн`;
  };
  const dur = ms => (ms == null ? '—' : ms < 1000 ? ms + ' мс' : (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + ' с');
  function chip(t) {
    if (!t.enabled)
      return t.source_cron && !t.switched
        ? '<span class="ops151-chip off">В pg_cron</span>'
        : '<span class="ops151-chip off">Выключена</span>';
    if (t.last_status === 'error') return '<span class="ops151-chip err">Ошибка</span>';
    if (t.last_status === 'slow') return '<span class="ops151-chip warn">Дольше нормы</span>';
    if (t.last_status === 'running') return '<span class="ops151-chip warn">Выполняется</span>';
    if (t.last_status === 'ok') return '<span class="ops151-chip">Работает</span>';
    return '<span class="ops151-chip off">Ещё не запускалась</span>';
  }
  function taskCard(t, manage) {
    const key = 't:' + t.name,
      busy = st.busy.has(key) ? ' disabled' : '',
      shadow = t.source_cron && !t.switched;
    const log = st.logs.get(t.name);
    return `<article class="ops151-task${t.enabled ? '' : ' off'}" data-ops-task="${E(t.name)}">
      <div class="ops151-top"><div style="min-width:0"><div class="ops151-title">${E(t.description || t.name)}</div><div class="ops151-name">${E(t.name)}</div></div>${chip(t)}</div>
      <div class="ops151-meta"><span>${E(every(t.every_s))}</span><span>Последний запуск: ${t.last_started_at ? E(ago(t.last_started_at)) : 'не было'}</span><span>Длительность: ${E(dur(t.last_duration_ms))}</span>${t.enabled ? `<span>Следующий: ${E(when(t.next_run_at))}</span>` : ''}<span>Запусков: ${Number(t.runs) || 0}${Number(t.failures) ? ' · ошибок: ' + Number(t.failures) : ''}</span></div>
      ${t.last_status === 'error' && t.last_error ? `<div class="ops151-err">${E(t.last_error)}${t.fail_count > 1 ? `\nОшибок подряд: ${Number(t.fail_count)} — следующий повтор ${E(when(t.next_run_at))}` : ''}</div>` : ''}
      ${shadow ? '<p class="ops151-note">Пока выполняется прежним расписанием pg_cron (теневой режим). Переключение на диспетчер — миграцией.</p>' : ''}
      <div class="ops151-acts">${manage ? `${t.enabled ? `<button type="button" class="btn ghost" data-ops-act="run"${busy} aria-label="Повторить задачу ${E(t.name)} сейчас">Повторить</button>` : ''}<button type="button" class="btn ghost" data-ops-act="toggle"${busy || (shadow ? ' disabled title="Включается миграцией переключения"' : '')} aria-pressed="${t.enabled}">${t.enabled ? 'Выключить' : 'Включить'}</button>` : ''}<button type="button" class="btn ghost" data-ops-act="log" aria-expanded="${!!log}">${log ? 'Скрыть журнал' : 'Журнал'}</button></div>
      ${log ? `<div class="ops151-log">${log.length ? log.map(l => `<div>${E(when(l.at))} · ${E(l.status || '')}${l.duration_ms != null ? ' · ' + E(dur(l.duration_ms)) : ''}${l.result ? ' · ' + E(l.result) : ''}${l.error ? ' · ' + E(l.error) : ''}</div>`).join('') : '<div>Записей пока нет</div>'}</div>` : ''}
    </article>`;
  }
  const jobWord = { pending: 'Ожидает', running: 'Выполняется', failed: 'Повтор', dead: 'Не выполнено' };
  function jobCard(j, manage) {
    const busy = st.busy.has('j:' + j.id) ? ' disabled' : '';
    return `<article class="ops151-task" data-ops-job="${Number(j.id)}">
      <div class="ops151-top"><div style="min-width:0"><div class="ops151-title">${E(j.kind)}</div><div class="ops151-name">№${Number(j.id)} · создано ${E(when(j.created_at))}</div></div><span class="ops151-chip${j.status === 'dead' ? ' err' : j.status === 'failed' ? ' warn' : ''}">${E(jobWord[j.status] || j.status)}</span></div>
      <div class="ops151-meta"><span>Попыток: ${Number(j.attempts) || 0} из ${Number(j.max_attempts) || 0}</span><span>${j.status === 'dead' ? 'Остановлено: ' + E(when(j.finished_at)) : 'Запуск: ' + E(when(j.run_at))}</span></div>
      ${j.last_error ? `<div class="ops151-err">${E(j.last_error)}</div>` : ''}
      ${manage && (j.status === 'failed' || j.status === 'dead') ? `<div class="ops151-acts"><button type="button" class="btn ghost" data-ops-act="retry"${busy}>Повторить</button></div>` : ''}
    </article>`;
  }
  function render() {
    const h = st.host;
    if (!h || !h.isConnected) return;
    const d = st.data;
    if (!d) {
      h.innerHTML = st.error
        ? `<div class="ops151"><h2>Фоновые задачи</h2><div class="notice">${E(st.error)}</div><div><button type="button" class="btn ghost" data-ops-act="reload">Повторить загрузку</button></div></div>`
        : '<div class="ops151" aria-busy="true"><h2>Фоновые задачи</h2><div class="ops151-skel"></div><div class="ops151-skel"></div><div class="ops151-skel"></div></div>';
      return;
    }
    const tasks = d.tasks || [],
      jobs = d.jobs || [],
      c = d.jobs_count || {},
      s = d.state || {},
      manage = !!d.can_manage;
    const last = s.last_tick_at ? (Date.now() - Date.parse(s.last_tick_at)) / 60000 : null;
    const on = tasks.filter(t => t.enabled).length,
      bad = tasks.filter(t => t.enabled && t.last_status === 'error').length;
    const pulse =
      last == null
        ? [
            'warn',
            'Диспетчер ещё не запускался',
            'Задачи начнут выполняться после первого прохода (задача pg_cron gimmi-dispatch-v151, раз в минуту).'
          ]
        : last > 3
          ? [
              'bad',
              `Диспетчер не запускался ${E(ago(s.last_tick_at))}`,
              'Проверь задачу pg_cron gimmi-dispatch-v151 и журнал cron.job_run_details.'
            ]
          : [
              bad ? 'warn' : '',
              `Диспетчер работает · последний проход ${E(ago(s.last_tick_at))}`,
              `Проход занял ${E(dur(s.last_tick_ms))}${s.summary ? ` · задач: ${Number(s.summary.tasks) || 0}, заданий: ${Number(s.summary.jobs) || 0}${Number(s.summary.errors) ? ', ошибок: ' + Number(s.summary.errors) : ''}` : ''}.`
            ];
    const errs = d.errors || [];
    h.innerHTML = `<div class="ops151">
      <div class="ops151-head"><h2>Фоновые задачи</h2><button type="button" class="btn ghost" data-ops-act="reload"${st.loading ? ' disabled' : ''}>↻ Обновить</button></div>
      <div class="ops151-pulse" role="status"><span class="ops151-dot ${pulse[0]}" aria-hidden="true"></span><div><b>${pulse[1]}</b><div class="ops151-note">${pulse[2]}</div></div></div>
      ${manage ? '' : '<p class="ops151-note">Менять задачи может только владелец площадки. Администратору раздел доступен для просмотра.</p>'}
      <div class="ops151-stats"><div class="ops151-stat"><b>${on} из ${tasks.length}</b><span>задач включено</span></div><div class="ops151-stat"><b>${bad}</b><span>с ошибкой</span></div><div class="ops151-stat"><b>${Number(c.pending) || 0}</b><span>заданий ждут</span></div><div class="ops151-stat"><b>${(Number(c.failed) || 0) + (Number(c.dead) || 0)}</b><span>заданий с ошибкой</span></div></div>
      <h3>Задачи по расписанию</h3>
      <div class="ops151-list">${tasks.length ? tasks.map(t => taskCard(t, manage)).join('') : '<div class="empty">Задач пока нет</div>'}</div>
      <h3>Очередь разовых заданий</h3>
      <div class="ops151-list">${jobs.length ? jobs.map(j => jobCard(j, manage)).join('') : `<div class="empty">Очередь пуста${Number(c.done_24h) ? ` · за сутки выполнено: ${Number(c.done_24h)}` : ''}</div>`}</div>
      <details${errs.length ? '' : ' hidden'}><summary>Последние ошибки (${errs.length})</summary><div class="ops151-log">${errs.map(l => `<div>${E(when(l.at))} · ${E(l.name || '')}${l.job_id ? ' №' + Number(l.job_id) : ''} · ${E(l.error || '')}</div>`).join('')}</div></details>
    </div>`;
  }
  async function load() {
    const seq = ++st.seq;
    st.loading = true;
    if (!st.data) render();
    try {
      const data = await rpc('list');
      if (seq !== st.seq) return;
      st.data = data;
      st.error = '';
    } catch (e) {
      if (seq !== st.seq) return;
      st.error = e?.message || 'Не удалось загрузить';
      if (st.data) say(st.error);
    } finally {
      if (seq === st.seq) {
        st.loading = false;
        render();
      }
    }
  }
  async function act(button) {
    const a = button.dataset.opsAct;
    if (a === 'reload') return load();
    const card = button.closest('[data-ops-task],[data-ops-job]');
    if (!card) return;
    if (a === 'log') {
      const name = card.dataset.opsTask;
      if (st.logs.has(name)) {
        st.logs.delete(name);
        return render();
      }
      try {
        st.logs.set(name, await rpc('log', { name }));
        render();
      } catch (e) {
        say(e?.message || 'Не удалось загрузить журнал');
      }
      return;
    }
    const isJob = a === 'retry',
      key = isJob ? 'j:' + card.dataset.opsJob : 't:' + card.dataset.opsTask;
    if (st.busy.has(key)) return;
    const t = isJob ? null : (st.data?.tasks || []).find(x => x.name === card.dataset.opsTask);
    if (
      a === 'toggle' &&
      t?.enabled &&
      !confirm(`Выключить задачу «${t.description || t.name}»? Пока она выключена, эта работа не выполняется.`)
    )
      return;
    st.busy.add(key);
    render();
    try {
      if (a === 'run') {
        await rpc('run', { name: t.name });
        say('Задача выполнится при ближайшем проходе диспетчера (в течение минуты)');
      }
      if (a === 'toggle') {
        await rpc('toggle', { name: t.name, enabled: !t.enabled });
        say(t.enabled ? 'Задача выключена' : 'Задача включена');
      }
      if (a === 'retry') {
        await rpc('retry_job', { id: Number(card.dataset.opsJob) });
        say('Задание вернулось в очередь');
      }
    } catch (e) {
      say(e?.message || 'Не удалось выполнить действие');
    } finally {
      st.busy.delete(key);
      await load();
    }
  }
  document.addEventListener('click', event => {
    const b = event.target.closest?.('#adminOpsV151 [data-ops-act]');
    if (!b || b.disabled) return;
    event.preventDefault();
    act(b);
  });
  window.gimmiOpsAdminV151 = {
    open(host) {
      st.host = host;
      st.logs.clear();
      render();
      load();
    },
    _test: { every, dur }
  };
})();
