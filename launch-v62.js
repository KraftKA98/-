async function launchRpcV62(action, data = {}) {
  if (action === 'notification_target' && !(await launchServerAvailableV62()))
    return notificationTargetFallbackV62(data.id);
  if (action === 'summary' && !(await launchServerAvailableV62()))
    throw Error('Серверная диагностика ещё не подключена');
  const r = await loadDeadlineV601(db.rpc('gimi_launch_v62', { p_action: action, p_data: data }), 12000);
  if (r.error) throw r.error;
  return r.data;
}
async function openConnectionCheckV62() {
  const stamp = accountStampV29();
  enterViewV50('connection-check-v62', () => openConnectionCheckV62());
  modal({
    title: 'Проверка подключения',
    body: '<section id="connectionCheckV62" role="status">Проверяем доступ к желаниям…</section>'
  });
  const host = $('connectionCheckV62'),
    started = performance.now();
  try {
    let q = db.from('requests').select('id').limit(1);
    const controller = typeof AbortController === 'undefined' ? null : new AbortController();
    if (controller && q.abortSignal) q = q.abortSignal(controller.signal);
    const r = await loadDeadlineV601(q, 12000, () => controller?.abort());
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    if (r.error) throw r.error;
    host.textContent =
      'Сервер ответил за ' +
      Math.round(performance.now() - started) +
      ' мс. Версия сайта: ' +
      (document.querySelector('meta[name="gimmi-version"]')?.content || 'неизвестна') +
      '. ' +
      (user ? 'Вход в аккаунт выполнен.' : 'Гостевой режим.');
  } catch {
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.textContent = 'Сервер не ответил вовремя. Проверь интернет и повтори попытку. ';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'btn ghost';
    retry.textContent = 'Повторить';
    retry.onclick = openConnectionCheckV62;
    host.append(retry);
  }
  if (!host.isConnected) return;
  const report = document.createElement('button');
  report.type = 'button';
  report.className = 'btn ghost block';
  report.textContent = 'Скачать технический отчёт';
  report.onclick = downloadDiagnosticV62;
  host.append(report);
  if (user) {
    const help = document.createElement('button');
    help.type = 'button';
    help.className = 'mini-link';
    help.textContent = 'Написать в поддержку';
    help.onclick = () => {
      openSupportCreateV30();
      const form = $('modal').querySelector('form');
      if (form) {
        form.elements.subject.value = 'Проблема с подключением';
        form.elements.body.value =
          'Версия: 151.0.0\nРежим: ' +
          (user ? 'вход выполнен' : 'гость') +
          '\nКоды ошибок: ' +
          (diagnosticLocalV62.map(x => x.code).join(', ') || 'не зарегистрированы') +
          '\n\nЧто произошло: ';
      }
    };
    host.append(help);
  }
}
function downloadDiagnosticV62() {
  const report = { version: '151.0.0', online: navigator.onLine !== false, events: diagnosticLocalV62 };
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
    url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = 'gimi-diagnostics-62.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function openLaunchStatusV62() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  enterViewV50('launch-status-v62', () => openLaunchStatusV62());
  modal({ title: 'Состояние сайта', body: '<section id="launchStatusV62">Получаем технические события…</section>' });
  const host = $('launchStatusV62');
  try {
    const s = await launchRpcV62('summary');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML =
      '<p class="small muted">Обезличенные технические события за 24 часа. Сбор выборочный: до 5 событий на открытие сайта, до 30 в минуту и 1000 в сутки на сервере. Отсутствие событий не означает отсутствие ошибок.</p>' +
      ((s.errors || [])
        .map(
          x =>
            `<article class="card"><b>${esc(x.code)} · ${gimmiCore.plural(x.hits, 'событие', 'события', 'событий')}</b><p class="small muted">${esc(x.phase)} · ${esc(x.agent)} · ${esc(x.version)}</p></article>`
        )
        .join('') || '<p>За последние сутки событий не зарегистрировано.</p>');
  } catch {
    if (host.isConnected && accountCurrentV29(stamp)) {
      host.textContent =
        launchServerReadyV62 === false
          ? 'Серверная диагностика ещё не подключена. Локальный технический отчёт доступен в проверке подключения. '
          : 'Не удалось получить диагностику. ';
      const b = document.createElement('button');
      b.className = 'btn ghost';
      b.textContent = 'Повторить';
      b.onclick = async () => {
        await launchServerAvailableV62(true);
        openLaunchStatusV62();
      };
      host.append(b);
    }
  }
}
const settingsBaseV62 = openProfileSettingsV36;
openProfileSettingsV36 = function () {
  const r = settingsBaseV62();
  if (!user) return r;
  const host = $('modal'),
    b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ghost block';
  b.textContent = 'Проверка подключения';
  b.onclick = openConnectionCheckV62;
  host.append(b);
  if (isAdmin || isOwner) {
    const status = b.cloneNode(true);
    status.textContent = 'Состояние сайта';
    status.onclick = openLaunchStatusV62;
    host.append(status);
  }
  return r;
};
// Notice repetition is folded, never discarded or marked read automatically.
function noticeClustersV62(rows) {
  const groups = new Map();
  for (const n of rows) {
    const key = JSON.stringify([
      n.title,
      n.offer_id || '',
      n.request_id || '',
      n.question_id || '',
      n.qa_event || '',
      n.auction_event || '',
      n.request_event || ''
    ]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }
  return [...groups.values()].map(items =>
    items.sort((a, b) => Number(!b.read_at) - Number(!a.read_at) || Date.parse(b.created_at) - Date.parse(a.created_at))
  );
}
function noticeEntryV62(n) {
  return `<article class="card notif ${n.read_at ? 'read' : ''}"><b>${esc(n.title)}</b><p class="small muted">${esc(n.body)} · ${esc(new Date(n.created_at).toLocaleString('ru-RU'))}</p>${notificationActionMarkup(n)}</article>`;
}
renderNotificationsV36 = function () {
  const host = $('noticePanelV36');
  if (!host) return;
  const groups = noticeGroupsV36(notifications).sort(
      (a, b) => Number(b.needs) - Number(a.needs) || Date.parse(b.rows[0].created_at) - Date.parse(a.rows[0].created_at)
    ),
    reply = groups.filter(g => g.needs),
    other = groups.filter(g => !g.needs),
    shown = noticeTabV36 === 'reply' ? reply : other;
  host.innerHTML = `<p class="small muted">13 декабря обновили <a href="./privacy.html#s5" target="_blank" rel="noopener">политику обработки данных</a>. Уточнили, где хранятся голосовые сообщения и как проверяются пароли.</p><div class="notice-tabs-v36" role="group" aria-label="Тип уведомлений"><button class="btn ${noticeTabV36 === 'reply' ? '' : 'ghost'}" onclick="setNoticeTabV36('reply')" aria-pressed="${noticeTabV36 === 'reply'}">Нужен ответ (${reply.length})</button><button class="btn ${noticeTabV36 === 'other' ? '' : 'ghost'}" onclick="setNoticeTabV36('other')" aria-pressed="${noticeTabV36 === 'other'}">Остальные (${other.length})</button></div><p class="small muted">Загружено событий · ${notifications.length}</p><button class="btn ghost block" onclick="markAllRead()">Отметить всё прочитанным</button><div id="notificationsList">${
    shown
      .map(
        g =>
          `<details class="notice-group-v36" ${g.needs || g.rows.length === 1 ? 'open' : ''}><summary>${esc(requests.find(r => r.id === g.rid)?.title || g.rows[0].title)} <span class="chip">${gimmiCore.plural(g.rows.filter(n => !n.read_at).length, 'новое', 'новых', 'новых')} · ${gimmiCore.plural(g.rows.length, 'событие', 'события', 'событий')}</span></summary>${noticeClustersV62(
            g.rows
          )
            .map(
              items =>
                noticeEntryV62(items[0]) +
                (items.length > 1
                  ? `<details class="notice-repeats-v62"><summary>Ещё ${gimmiCore.plural(items.length - 1, 'событие', 'события', 'событий')}</summary>${items.slice(1).map(noticeEntryV62).join('')}</details>`
                  : '')
            )
            .join('')}</details>`
      )
      .join('') || '<p class="empty">В этом разделе событий нет.</p>'
  }</div>${noticeMoreV138 ? '<button type="button" class="btn ghost block" onclick="olderAlertsV138(this)">Показать ещё</button>' : ''}<button class="btn ghost block" onclick="openSavedSearches()">Сохранённые поиски</button>`;
};
const noticeActionBaseV62 = notificationActionMarkup;
notificationActionMarkup = function (n) {
  if (
    /^Поддержка.*№/.test(n.title || '') ||
    (n.offer_id &&
      (['Сделка ждёт следующего шага', 'Наступил согласованный срок сделки', 'Напоминание о сроке сделки'].includes(
        n.title
      ) ||
        (n.title || '').startsWith('Срок сделки')))
  )
    return `<button class="btn ghost" onclick="openNoticeTargetV62('${n.id}')">${(n.title || '').startsWith('Поддержка') ? 'Открыть обращение' : 'Открыть этапы сделки'}</button>`;
  return noticeActionBaseV62(n);
};
async function openNoticeTargetV62(id) {
  if (!requireAuth() || !startAction('notice62:' + id)) return;
  const stamp = accountStampV29(),
    actor = user.id;
  try {
    const t = await launchRpcV62('notification_target', { id });
    if (!accountCurrentV29(stamp)) return;
    if (t.kind === 'support') await openSupportTicketV30(t.id);
    else if (t.kind === 'support_list') return openSupportV30();
    else if (t.kind === 'deal') await openDealFlow(t.id);
    else return toast('Это событие уже недоступно');
    if (!accountCurrentV29(stamp)) return;
    const r = await loadDeadlineV601(
      db.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', id).eq('recipient_id', actor),
      12000
    );
    if (r.error) throw r.error;
    if (accountCurrentV29(stamp)) {
      const n = notifications.find(n => n.id === id);
      if (n) n.read_at = new Date().toISOString();
      updateBadge();
    }
  } catch {
    if (accountCurrentV29(stamp)) toast('Не удалось открыть событие. Повтори попытку.');
  } finally {
    endAction('notice62:' + id);
  }
}

async function notificationTargetFallbackV62(id) {
  const stamp = accountStampV29(),
    notice = notifications.find(n => n.id === id);
  if (!notice || !user) throw Error('Недоступно');
  if ((notice.title || '').startsWith('Поддержка')) {
    const number = Number((notice.title || '').match(/№([0-9]+)/)?.[1]);
    if (!number) return { kind: 'unavailable' };
    for (let offset = 0; offset < 300; offset += 30) {
      const s = await loadDeadlineV601(serviceRpcV30('tickets', { offset }), 12000);
      if (!accountCurrentV29(stamp)) return { kind: 'unavailable' };
      const t = s.items?.find(t => Number(t.number) === number);
      if (t) return { kind: 'support', id: t.id };
      if ((s.items || []).length < 30) break;
    }
    return { kind: 'support_list' };
  }
  if (notice.offer_id) {
    const r = await loadDeadlineV601(
      db.from('deals').select('id').eq('offer_id', notice.offer_id).order('selected_at', { ascending: false }).limit(1),
      12000
    );
    if (r.error) throw r.error;
    if (!accountCurrentV29(stamp)) return { kind: 'unavailable' };
    return r.data?.[0] ? { kind: 'deal', id: r.data[0].id } : { kind: 'unavailable' };
  }
  return { kind: 'unavailable' };
}
const needsReplyBaseV62 = noticeNeedsReplyV36;
noticeNeedsReplyV36 = n => (!n.read_at && /^Поддержка · ответ/.test(n.title || '')) || needsReplyBaseV62(n);
const supportBaseV62 = openSupportV30;
openSupportV30 = async function (...args) {
  const result = await supportBaseV62(...args);
  if (result?.host?.isConnected && user?.id === result.actor) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mini-link';
    b.textContent = 'Проверка подключения и технический отчёт';
    b.onclick = openConnectionCheckV62;
    result.host.prepend(b);
  }
  return result;
};
