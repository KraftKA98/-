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
      siteVersionV62() +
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
          'Версия: ' +
          siteVersionV62() +
          '\nРежим: ' +
          (user ? 'вход выполнен' : 'гость') +
          '\nКоды ошибок: ' +
          (diagnosticLocalV62.map(x => x.code).join(', ') || 'не зарегистрированы') +
          '\n\nЧто произошло: ';
      }
    };
    host.append(help);
  }
}
/* Номер выпуска из сборки: им подписаны обращения и технический отчёт (п. 621). */
function siteVersionV62() {
  return document.querySelector('meta[name="gimmi-version"]')?.content || 'неизвестна';
}
function downloadDiagnosticV62() {
  const report = { version: siteVersionV62(), online: navigator.onLine !== false, events: diagnosticLocalV62 };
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
/* Новый аудит, п. 421: «Проверка подключения» и «Состояние сайта» — строки общего списка настроек (settings-v164.js). */
/* Новый аудит, п. 494: одно событие — одна строка: фото вещи, что случилось, о чём, справа время. Нажатие на строку
   открывает то же, что раньше открывала кнопка; кнопки видны там, где ответ — одно слово («Принять», «Продлить»…).
   События одного желания собраны под последним (или под тем, что ждёт ответа): ничего не выброшено и само не читается. */
const noticeWishV164 = n => requests.find(r => r.id === (n.request_id || offers.find(o => o.id === n.offer_id)?.request_id));
function noticePicV164(n) {
  const r = noticeWishV164(n), photo = r?.image_paths?.[0], text = n.title || '',
    icon = /сообщени|комментари|вопрос/i.test(text) ? 'chat' : /звонок/i.test(text) ? 'phone' : /встреч|место|Идём вместе/i.test(text) ? 'calendar' : /^Безопасность/.test(text) ? 'key' : 'bell';
  return `<span class="notice-pic-v164" aria-hidden="true">${r ? gimmiWishArtV159(r.category, r.title) : uiIcon(icon)}${photo ? `<img data-request-photo="${esc(photo)}" alt="" loading="lazy" hidden>` : ''}</span>`;
}
function noticeEntryV164(n, lead = true) {
  const name = lead ? noticeWishV164(n)?.title || n.subject || '' : '', turn = noticeNeedsReplyV36(n);
  const pausedOffer = /^Новое предложение/.test(n.title || '') && ['revoked','resuming'].includes(window.gimmiConsentStateV157?.());
  /* Название уже стоит строкой выше: в тексте его не повторяем. */
  const own = window.gimmiNoticePast?.state(n) || String(n.body || ''), body = name && own.startsWith(`«${name}»: `) ? own.slice(name.length + 4).replace(/^./, c => c.toUpperCase()) : own;
  return `<article class="notif${n.read_at ? ' read' : turn ? ' is-turn' : ''}"><button type="button" class="notice-row-v164" data-action="notice-row" data-notice="${esc(n.id)}"${pausedOffer ? ' disabled' : ''}>${lead ? noticePicV164(n) : ''}<span class="notice-text-v164"><span class="notice-top-v164"><b>${esc(n.title)}</b>${gimmiCore.when(n.created_at)}</span>${name ? `<span class="notice-wish-v164"><span class="notice-title-v164">${esc(name)}</span></span>` : ''}<span class="notice-body-v164 small muted">${esc(body)}</span>${n.read_at ? '' : `<span class="sr-only">${turn ? 'Ждёт твоего ответа' : 'Новое'}</span>`}</span></button><span class="notice-acts-v164">${pausedOffer ? '' : notificationActionMarkup(n) + (window.gimmiOfferEdit?.reuseNotice(n) || '')}</span></article>`;
}
function noticeGroupV164(g) {
  const lead = g.rows.find(noticeNeedsReplyV36) || g.rows[0], rest = g.rows.filter(n => n !== lead), fresh = rest.filter(n => !n.read_at).length;
  return `<section class="notice-group-v36">${noticeEntryV164(lead)}${rest.length ? `<details class="notice-repeats-v62"><summary>Ещё ${gimmiCore.plural(rest.length, 'событие', 'события', 'событий')}${fresh ? ` · ${gimmiCore.plural(fresh, 'новое', 'новых', 'новых')}` : ''}</summary>${rest.map(n => noticeEntryV164(n, false)).join('')}</details>` : ''}</section>`;
}
/* Кнопки, которые сразу что-то меняют: нажатие на строку их не нажимает. */
const NOTICE_ANSWERS_V164 = '[data-nudge-act],[data-action="weekly-off"],[data-action="sec-open"],[data-action="notice-answer"],[data-action="call-notice"],[data-action="price-answer"],[data-action^="again-"],[data-on-click^="renewFromNotice"]';
gimmiCore.actions.on('notice-row', async el => {
  const n = notifications.find(x => x.id === el.dataset.notice), card = el.closest('.notif');
  if (!n || !user) return;
  /* Таблица «вид → экран» догружается вместе со списком. Нажали раньше — дожидаемся её: иначе запись только отмечалась
     прочитанной и ничего не открывалось. */
  if (n.kind && !window.gimmiNoticeGo) {
    if (el.ariaBusy === 'true') return;
    const same = gimmiCore.same();
    el.ariaBusy = 'true';
    try {
      await gimmiCore.lazy('notice-go-v164.js', () => window.gimmiNoticeGo);
    } catch (e) {
      gimmiCore.report('notice-go', 'launch-v62', e);
      if (same()) toast('Не получилось открыть. Проверь интернет и попробуй ещё раз');
      return;
    } finally {
      el.ariaBusy = null;
    }
    if (!same()) return;
  }
  if (n.kind && window.gimmiNoticeGo?.KINDS[n.kind]) return void gimmiNoticeGo.open(n);
  const go = [...card.querySelectorAll('.notice-acts-v164 button')].find(b => !b.matches(NOTICE_ANSWERS_V164));
  if (go) return void go.click();
  if (n.request_id) return void goToMatchedRequest(n.request_id, n.id);
  /* Открывать нечего (вход с нового устройства, сервисная новость): показываем текст целиком и отмечаем прочитанным. */
  card.classList.toggle('is-open');
  if (!n.read_at) {
    card.classList.remove('is-turn');
    card.classList.add('read');
    markAuctionNoticeRead(n.id, user.id).catch(e => gimmiCore.report('notice-read', 'launch-v62', e));
  }
});
/* 164.3.83 (аудит, п. 073): окно уведомлений — одна лента событий по времени; дела, которые ждут ответа, — в «Моих делах»
   (tasks-v164.js), сверху строка с их числом. */
function renderNotificationsV36() {
  const host = $('noticePanelV36');
  if (!host) return;
  window.gimmiNoticePast?.read();
  host.innerHTML = `<div id="noticeTasksV164" class="notice-tasks-v164">${window.gimmiTasks?.bellLine() || ''}</div><p class="small muted">13 декабря обновили <a href="./privacy.html#s5" target="_blank" rel="noopener">политику обработки данных</a>. Уточнили, где хранятся голосовые сообщения и как проверяются пароли.</p><p class="small muted">Загружено событий · ${notifications.length}</p><button class="btn ghost block" data-on-click="markAllRead()">Отметить всё прочитанным</button><div id="notificationsList">${
    noticeGroupsV36(notifications)
      .map(noticeGroupV164)
      .join('') || '<p class="empty">Событий пока нет.</p>'
  }</div>${noticeMoreV138 ? '<button type="button" class="btn ghost block" data-on-click="olderAlertsV138(this)">Показать ещё</button>' : ''}<button class="btn ghost block" data-on-click="openSavedSearches()">Сохранённые поиски</button>`;
  window.gimmiOffers?.reuseNotices(notifications,host);
}
const noticeActionBaseV62 = notificationActionMarkup;
notificationActionMarkup = function (n) {
  if (
    /^Поддержка.*№/.test(n.title || '') ||
    (n.offer_id &&
      (['Сделка ждёт следующего шага', 'Получилось?', 'Наступил согласованный срок сделки', 'Напоминание о сроке сделки'].includes(
        n.title
      ) ||
        (n.title || '').startsWith('Срок сделки')))
  )
    return `<button class="btn ghost" data-on-click="openNoticeTargetV62('${n.id}')">${(n.title || '').startsWith('Поддержка') ? 'Открыть обращение' : 'Открыть сделку'}</button>`;
  if (/^(Продавец|Покупатель) удалил аккаунт$/.test(n.title || ''))
    return `${n.request_id ? noticeActionBaseV62(n) : ''}<button class="btn ghost" data-action="departed-archive" data-role="${n.title.startsWith('Прод') ? 'buyer' : 'seller'}">${n.title.startsWith('Прод') ? 'Мои покупки' : 'Мои продажи'}</button>`;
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
