/* Shared presentation for server-confirmed events. */
function steps153(labels, current) {
  return (
    '<ol class="steps153">' +
    labels
      .map((l, i) => `<li ${i < current ? 'class="done"' : i === current ? 'aria-current="step"' : ''}>${esc(l)}</li>`)
      .join('') +
    '</ol>'
  );
}
function published153(row) {
  const root = $('modal'),
    heading = root.querySelector('.modalhead');
  if (!heading || !row || row.buyer_id !== user?.id) return;
  const current = row.status === 'open' && !row.is_hidden && requestIsCurrent(row);
  const hasReply = offers.some(o => o.request_id === row.id);
  heading.insertAdjacentHTML(
    'afterend',
    `<section class="panel153" role="status"><b>${current ? 'Желание в каталоге' : 'Желание сохранено'}</b>
 ${current ? steps153(['Публикация', 'Отклики', 'Выбор', 'Сделка'], hasReply ? 2 : 1) : ''}
 <p class="small">${current ? (hasReply ? 'Уже есть ответы. Сравни условия ниже.' : 'Ждём продавцов. О новых предложениях сообщим в уведомлениях.') : 'Проверь статус и срок актуальности перед показом в каталоге.'}</p>
 <button class="mini-link" type="button" data-on-click="openRequestEditor('${row.id}')">Уточнить желание</button></section>`
  );
}
function dealProgress153(s) {
  const order = [
    'selected',
    'agreed',
    ...(s.service ? ['started', 'work_done'] : ['ready', 'shipped']),
    'received',
    'completed'
  ];
  const stage = s.stage === 'agreement' ? 'selected' : s.stage;
  if (!order.includes(stage)) return '';
  const actor =
    stage === 'selected'
      ? !s.buyer_agreed && !s.seller_agreed
        ? 'Обе стороны'
        : s.buyer_agreed
          ? 'Продавец'
          : 'Покупатель'
      : stage === 'completed'
        ? ''
        : ['work_done', 'shipped', 'received'].includes(stage)
          ? 'Покупатель'
          : stage === 'ready'
            ? 'Участники сделки'
            : 'Продавец';
  return `<div class="panel153"><b>${esc(dealStageLabels[s.stage])}</b>${steps153(['Выбор', 'Условия', s.service ? 'Работа' : 'Подготовка', s.service ? 'Результат' : 'Отправка', 'Получение', 'Итог'], order.indexOf(stage))}
 ${actor ? '<p class="small">Следующий шаг · ' + actor + '</p>' : ''}
 <div class="actions153">${s.request_id ? `<button class="btn ghost" data-id="${esc(s.request_id)}" data-on-click="showRequest(this.dataset.id)">Желание</button>` : ''}
 ${s.offer_id ? `<button class="btn ghost" data-id="${esc(s.offer_id)}" data-on-click="openChat(this.dataset.id)">Чат</button>` : ''}</div></div>`;
}
function roles153(id, seller) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return '';
  return `<div class="actions153"><button class="btn ${seller ? 'ghost' : ''}" aria-pressed="${!seller}" data-on-click="openBuyerReputation('${id}')">Покупатель</button><button class="btn ${seller ? '' : 'ghost'}" aria-pressed="${seller}" data-on-click="showSeller('${id}')">Продавец</button></div>`;
}
/* 164.3.77 (аудит, п. 007): блоки, в которых новичку нечего показать, появляются вместе с содержимым: достижения — после первого
   желания, предложения или сделки, напоминание о сделке (journey-v59.js) — после первой сделки. Пока данные не загружены, ничего не прячем. */
const ownDeals164 = () => deals.some(d => d.buyer_id === user.id || d.seller_id === user.id);
const started164 = () =>
  !requestsReadyV138 ||
  (ownPage153?.buyer === user.id && ownPage153.total > 0) ||
  requests.some(r => r.buyer_id === user.id) ||
  offers.some(o => o.seller_id === user.id) ||
  ownDeals164();
const awardsPanel164 =
  '<details class="panel153" data-section153="awards" data-on-toggle="if(this.open)progress153(this.lastElementChild)"><summary>Мои достижения</summary><div></div></details>';
let awardsKnown164 = '',
  awardsAsked164 = '';
const awards164 = () => {
  if (started164() || awardsKnown164 === user.id) return awardsPanel164;
  // Своих желаний и предложений нет, но достижение могло прийти за совместную покупку или отзыв — спрашиваем один раз.
  const actor = user.id;
  if (awardsAsked164 === actor) return '';
  awardsAsked164 = actor;
  profileReadV138('awards', () => gimmiCore.rpc('gimmi_pure_v153', { p_action: 'awards', p_data: {} }))
    .then(stats => {
      if (actor !== user?.id || !Object.values(stats || {}).some(x => Number(x?.count) > 0)) return;
      awardsKnown164 = actor;
      const next = document.querySelector('#profileContent [data-section153=consent]');
      if (next && !document.querySelector('#profileContent [data-section153=awards]')) next.insertAdjacentHTML('beforebegin', awardsPanel164);
    })
    .catch(e => gimmiCore.report('awards', 'pure-v153', e));
  return '';
};
function account153() {
  if (!user) return '';
  return `${workspace.account()}${awards164()}<details class="panel153" data-section153="consent" data-on-toggle="if(this.open)showConsent153(this.lastElementChild)"><summary>Диагностика и согласие</summary><div></div></details>${docs164()}${motion164()}`;
}
/* 164: профиль → «Документы и правила»; список — ленивым модулем docs-v164.js при первом раскрытии.
   При перерисовке профиля renderProfile сам раскрывает панель снова — список уже в ней (или придёт в новую). */
/* 164.3 (аудит, п. 072): тот же выключатель анимаций, что в подвале главной, — в профиле. */
const motionOff164 = () => document.documentElement.dataset.motionV64 === 'off';
const motion164 = () =>
  `<button type="button" class="btn ghost block" data-action="motion-v164" aria-pressed="${motionOff164()}">${motionOff164() ? 'Включить анимации' : 'Отключить анимации'}</button>`;
gimmiCore.actions.on('motion-v164', el => {
  toggleMotionV64();
  el.textContent = motionOff164() ? 'Включить анимации' : 'Отключить анимации';
  el.setAttribute('aria-pressed', String(motionOff164()));
});
const docs164 = () => {
  const body = window.gimmiDocsV164?.() || '';
  return (
    '<details class="panel153 pdocs-v164" data-section153="docs"><summary data-action="docs-v164"><svg class="pdocs-ico-v164" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg><span>Документы и правила</span><svg class="pdocs-go-v164" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></summary><div>' +
    body +
    '</div></details>'
  );
};
gimmiCore.actions.on('docs-v164', el => {
  const box = el.nextElementSibling;
  if (!box || box.childElementCount) return;
  gimmiCore
    .lazy('docs-v164.js', () => window.gimmiDocsV164)
    .then(fill => {
      const d = box.isConnected ? box.parentElement : document.querySelector('.pdocs-v164');
      if (d) {
        fill(d.lastElementChild);
        d.open = true;
      }
    })
    .catch(e => {
      gimmiCore.report('docs_v164', 'pure-v153', e);
      box.innerHTML =
        '<p>Не удалось загрузить список. <a href="./docs.html" target="_blank" rel="noopener">Все документы</a></p>';
    });
});
(() => {
  const vp = window.visualViewport;
  function resize() {
    document.documentElement.style.setProperty('--chat-height', Math.max(170, (vp?.height || innerHeight) - 10) + 'px');
  }
  resize();
  (vp || window).addEventListener('resize', resize, { passive: true });
  const panel = $('profileContent');
  if (panel)
    new MutationObserver(() => {
      const population = panel.querySelector(':scope > .population-v57');
      // 154.1: after the community block only the help footer («Поддержка», «Идеи для Гимми») may follow.
      const tail = population?.nextElementSibling;
      if (population && tail && !(tail.matches('.profile-help-v154') && tail === panel.lastElementChild))
        panel.append(population);
    }).observe(panel, { childList: true });
})();
async function progress153(host) {
  const actor = user?.id;
  if (!actor || !host?.isConnected) return;
  host.textContent = 'Проверяем события…';
  try {
    await lazyScriptV138('account-v153.js');
    if (host.isConnected && actor === user?.id) await window.gimmiAwards153(host, actor);
  } catch {
    if (host.isConnected && actor === user?.id)
      host.innerHTML =
        '<p>Не удалось получить данные.</p><button class="btn ghost" data-on-click="progress153(this.parentElement)">Повторить</button>';
  }
}
// One listener until a chat is opened, then the multi-reply module owns its lifecycle.
(() => {
  const box = $('modal');
  const observer = new MutationObserver(() => {
    if (!box.classList.contains('chat-modal')) return;
    observer.disconnect();
    lazyScriptV138('multireply-v125.js').catch(() => observer.observe(box, { attributeFilter: ['class'] }));
  });
  observer.observe(box, { attributeFilter: ['class'] });
})();
function sellerScreen153(name, args) {
  const key = name + 'Impl153';
  if (typeof window[key] === 'function') return window[key](...args);
  const actor = user?.id;
  return lazyScriptV138('seller-screens-v153.js').then(
    () => {
      if (actor === user?.id) return window[key](...args);
    },
    () => toast('Проверь соединение и открой раздел ещё раз.')
  );
}
