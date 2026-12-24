/* ГИММИ 164.3.90 (аудит, п. 290): строка «Telegram» в настройках уведомлений. Привязка — одноразовой ссылкой на бота.
   В Telegram уходит только вид события, без имён, цен и текста сообщений. Файл по требованию (assist-entry-v164.js). */
(() => {
  'use strict';
  let host = null, link = '';
  async function ask(action) {
    const { data, error } = await db.rpc('gimmi_messenger', { p_action: action });
    if (error) throw error;
    return data;
  }
  function draw(state) {
    if (!host?.isConnected) return;
    const on = state.links?.some(l => l.channel === 'telegram');
    if (!state.on && !on) return host.remove();
    host.innerHTML = `<strong>Telegram</strong><p class="small muted">${on ? 'Подключён: сообщим о предложениях, сообщениях и сделках. Имён, цен и текста переписки там не будет.'
      : link ? 'Открой бота и нажми «Старт», потом вернись сюда. Ссылка действует 15 минут и только для тебя.'
        : 'Сообщим о предложениях, сообщениях и сделках — без имён, цен и текста переписки. Telegram в России может работать с перебоями, поэтому оставь и уведомления на устройстве.'}</p>
      <div class="push-actions-v67">${on ? '<button type="button" class="mini-link" data-action="messenger-off">Отключить</button>'
        : link ? `<a class="btn" href="${gimmiCore.esc(link)}" target="_blank" rel="noopener noreferrer">Открыть бота</a><button type="button" class="btn ghost" data-action="messenger-check">Проверить</button>`
          : '<button type="button" class="btn" data-action="messenger-link">Подключить Telegram</button>'}</div>`;
  }
  async function step(button, run) {
    button.disabled = true;
    try { await run(); }
    catch (e) { button.disabled = false; toast('Не получилось: ' + gimmiCore.humanError(e)); }
  }
  gimmiCore.actions.on('messenger-link', button => step(button, async () => {
    const url = String((await ask('code')).url || '');
    if (!/^https:\/\/t\.me\/\w+\?start=[0-9a-f]{32}$/.test(url)) throw Error('Неверная ссылка');
    link = url; // открывает её сам человек: окно, открытое после ответа сервера, iPhone блокирует
    draw({ on: true, links: [] });
    host.querySelector('a')?.focus();
  }));
  gimmiCore.actions.on('messenger-check', button => step(button, async () => {
    const state = await ask('state');
    if (state.links?.length) link = ''; else toast('Пока не подключено: нажми «Старт» в боте');
    draw(state);
  }));
  gimmiCore.actions.on('messenger-off', button => step(button, async () => { draw(await ask('unlink')); toast('Telegram отключён'); }));
  async function mount({ row }) {
    if (!row?.isConnected || document.getElementById('messengerRowV164')) return;
    host = document.createElement('section'); host.id = 'messengerRowV164'; host.className = 'push-row-v67'; host.setAttribute('aria-live', 'polite');
    row.after(host);
    try { draw(await ask('state')); } catch (e) { host.remove(); throw e; }
  }
  document.addEventListener('gimmi:account', () => { link = ''; });
  window.gimmiAssist = { ...window.gimmiAssist, messenger_notify: mount };
})();
