/* ГИММИ 157.10 · CL2-BIZ-02: письма на почту — настройки, отписка по ссылке, выбор после публикации желания.
   Отправка писем начнётся после подключения почтового сервиса (CL2-BIZ-03); очередь и настройки уже работают. */
(() => {
  'use strict';
  const H = gimmiCore.html;
  const mailRpcV157 = (action, data) => gimmiCore.rpc('gimmi_mail_v157', { p_action: action, p_data: data || {} }, { module: 'mail-v157' });
  const say = t => { if (typeof toast === 'function') toast(t); };
  const KINDS = [['offers', 'Новые предложения по моим желаниям'], ['chosen', 'Покупатель выбрал моё предложение'], ['questions', 'Вопросы и ответы по желаниям']];
  // 164.3.88 (аудит, п. 261): как часто писать продавцу о желаниях, которые ему подходят.
  const PACE = [['hour', 'Сразу, но не чаще письма в час'], ['day', 'Раз в день одним письмом'], ['off', 'Не присылать']];
  const NAMES = { offers: 'о новых предложениях', chosen: 'о выбранных предложениях', questions: 'о вопросах и ответах', wishes: 'о новых желаниях', all: 'с ГИММИ' };

  // Блок настроек в окне «Уведомления».
  async function mount(host) {
    if (!host || typeof user === 'undefined' || !user) return;
    host.innerHTML = '<p class="small muted">Загружаем настройки писем…</p>';
    let p;
    try { p = await mailRpcV157('get'); } catch (e) { gimmiCore.report('mail-get', 'mail-v157', e); host.innerHTML = ''; return; }
    if (!host.isConnected) return;
    host.innerHTML = String(H`<h3>Письма на почту</h3><p class="small mail-note-v164">Письма пока не отправляем. <span>Включи уведомления на телефон. </span><gimmi-push-hint></gimmi-push-hint></p><p class="small muted">Отметь, о чём писать, когда начнём.</p>${p?.has_email ? '' : H`<p class="small muted">К аккаунту не привязана почта — письма приходить не будут.</p>`}
      ${KINDS.map(([k, t]) => H`<label class="growth-check"><input type="checkbox" data-mail-kind="${k}" ${p?.[k] === false ? '' : H.raw('checked')}> ${t}</label>`)}
      <label class="fieldlabel" for="mailWishesV164">Новые желания по моим подпискам</label><select id="mailWishesV164" class="field" data-mail-pace>${PACE.map(([k, t]) => H`<option value="${k}" ${p?.wishes === k ? H.raw('selected') : ''}>${t}</option>`)}</select>`);
  }
  document.addEventListener('change', async e => {
    const box = e.target.closest?.('[data-mail-kind],[data-mail-pace]');
    if (!box) return;
    const pace = box.dataset.mailPace != null, on = pace ? box.value !== 'off' : box.checked;
    box.disabled = true;
    try { await mailRpcV157('set', pace ? { wishes: box.value } : { [box.dataset.mailKind]: on }); say(on ? 'Запомнили. Письма пока не отправляем' : 'Запомнили: писать об этом не будем'); }
    catch (err) { if (pace) void mount(box.parentElement); else box.checked = !on; say(gimmiCore.humanError(err)); }
    finally { box.disabled = false; }
  });

  // Ссылка «Отписаться» из письма: ?unsubscribe=<токен>&kind=offers — работает и без входа.
  async function unsubscribe() {
    const q = new URLSearchParams(location.search), token = q.get('unsubscribe');
    if (!token) return;
    const kind = q.get('kind') || 'all';
    q.delete('unsubscribe'); q.delete('kind');
    try { history.replaceState(history.state, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } catch (e) { gimmiCore.report('mail-url', 'mail-v157', e); }
    let text;
    try { await mailRpcV157('unsubscribe', { token, kind }); text = `Готово: письма ${NAMES[kind] || NAMES.all} больше не придут. Включить снова можно в профиле: Уведомления → Письма на почту.`; }
    catch (e) { text = gimmiCore.humanError(e); }
    /* новый аудит, п. 533: пока шёл ответ, человек мог что-то открыть — тогда сообщением, а не окном поверх */
    if (typeof modal === 'function' && !document.getElementById('overlay').classList.contains('show')) modal({ title: 'Письма на почту', body: String(H`<p>${text}</p><button type="button" class="btn block" data-action="mail-close">Понятно</button>`) });
    else say(text);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', unsubscribe, { once: true }); else void unsubscribe();

  gimmiCore.actions.on('mail-close', () => { if (typeof closeModal === 'function') closeModal(); });
  window.gimmiMailV157 = { mount, rpc: mailRpcV157 };
})();
