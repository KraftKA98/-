// ГИММИ v146: раздел «Алиса» в профиле — привязка навыка Алисы одноразовым кодом и список привязанных устройств.
(function () {
  'use strict';
  const core = {
    digits: v => String(v || '').replace(/\D/g, '').slice(0, 6),
    kind: k => k === 'user' ? 'Аккаунт Яндекса' : 'Устройство без входа в Яндекс',
    date: v => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; },
    message(result) {
      if (result && result.ok) return 'Готово! Алиса привязана. Скажи ей: «готово» — и можно диктовать желание.';
      if (result && result.reason === 'locked') return 'Слишком много неверных попыток. Попробуй снова через 15 минут.';
      const left = Number(result && result.left) || 0;
      return 'Код не подошёл или уже истёк. Попроси у Алисы новый код.' + (left ? ` Осталось попыток: ${left}.` : '');
    },
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
  if (typeof document === 'undefined') return;
  const safe = v => typeof esc === 'function' ? esc(v) : String(v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  async function loadLinks() {
    const host = document.getElementById('aliceLinksV146'); if (!host) return;
    try {
      const { data, error } = await db.rpc('gimi_alice_links_v146'); if (error) throw error;
      if (!host.isConnected) return;
      const list = Array.isArray(data) ? data : [];
      host.innerHTML = list.length
        ? '<h3>Привязанные устройства</h3>' + list.map(l => `<div class="alice-link-v146"><div><b>${safe(core.kind(l.kind))}</b><span class="small muted">Привязано ${safe(core.date(l.linked_at))}${l.last_used_at ? ' · последний раз ' + safe(core.date(l.last_used_at)) : ''}</span></div><button type="button" class="btn ghost" data-alice-unlink-v146="${safe(l.id)}">Отвязать</button></div>`).join('')
        : '<p class="small muted">Пока ничего не привязано.</p>';
    } catch (e) { if (host.isConnected) host.innerHTML = '<p class="small muted">Не удалось загрузить список. Попробуй позже.</p>'; }
  }
  function openAliceV146() {
    if (typeof requireAuth === 'function' && !requireAuth()) return;
    modal({ title: '🎙 Алиса', body: `<section class="alice-v146" data-workspace-private>
      <p>Публикуй желания голосом и узнавай про отклики — через навык Алисы на колонке или в телефоне.</p>
      <ol class="alice-steps-v146"><li>Скажи: <b>«Алиса, запусти навык ГИММИ»</b>.</li><li>Алиса назовёт код из шести цифр. Он действует 10 минут.</li><li>Введи код здесь.</li></ol>
      <form id="aliceFormV146" autocomplete="off"><label class="fieldset" style="display:block"><span class="fieldlabel">Код от Алисы</span><input class="field alice-code-v146" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="11" placeholder="000 000" required aria-describedby="aliceNoteV146"></label>
      <p id="aliceNoteV146" class="small" role="status" aria-live="polite"></p><button class="btn block" type="submit">Привязать</button></form>
      <div id="aliceLinksV146" class="alice-links-v146"><p class="small muted">Загрузка…</p></div>
      <p class="small muted">Навык получает только текст твоих фраз и обезличенный идентификатор от Яндекса. Отвязать можно здесь или сказать Алисе: «отвяжи аккаунт».</p></section>` });
    loadLinks();
  }
  window.openAliceV146 = openAliceV146;

  document.addEventListener('submit', async e => {
    const form = e.target; if (!form || form.id !== 'aliceFormV146') return;
    e.preventDefault();
    const note = document.getElementById('aliceNoteV146'), button = form.querySelector('button[type="submit"]'), code = core.digits(form.code.value);
    if (code.length !== 6) { note.textContent = 'В коде шесть цифр.'; return; }
    button.disabled = true; note.textContent = 'Проверяем…';
    try {
      const { data, error } = await db.rpc('gimi_alice_confirm_v146', { p_code: code }); if (error) throw error;
      note.textContent = core.message(data);
      if (data && data.ok) { form.reset(); loadLinks(); }
    } catch (err) { note.textContent = 'Не получилось проверить код. Попробуй ещё раз.'; }
    finally { button.disabled = false; }
  });
  document.addEventListener('click', async e => {
    const open = e.target.closest && e.target.closest('[data-alice-open-v146]');
    if (open) { openAliceV146(); return; }
    const un = e.target.closest && e.target.closest('[data-alice-unlink-v146]'); if (!un) return;
    un.disabled = true;
    try { const { error } = await db.rpc('gimi_alice_unlink_v146', { p_id: un.dataset.aliceUnlinkV146 }); if (error) throw error; if (typeof toast === 'function') toast('Устройство отвязано'); }
    catch (err) { if (typeof toast === 'function') toast('Не получилось отвязать. Попробуй позже.'); }
    loadLinks();
  });

  let timer = 0;
  function paint() {
    const shortcuts = document.querySelector('#profile .profile-shortcuts');
    if (shortcuts && !shortcuts.querySelector('[data-alice-open-v146]')) {
      const b = document.createElement('button'); b.type = 'button'; b.className = shortcuts.querySelector('button')?.className || 'btn ghost'; b.dataset.aliceOpenV146 = ''; b.textContent = '🎙 Алиса'; shortcuts.append(b);
    }
  }
  // ГИММИ 158 (AUDIT-026): кнопка живёт только в профиле — наблюдаем страницу профиля, а не весь документ.
  const profilePage = document.getElementById('profile');
  if (profilePage) new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(paint, 120); }).observe(profilePage, { childList: true, subtree: true });
  // Ссылка из навыка (?alice=1): после входа сразу открывает раздел.
  if (new URLSearchParams(location.search).get('alice') === '1') {
    let tries = 0; const wait = setInterval(() => {
      tries++;
      if (typeof user !== 'undefined' && user) { clearInterval(wait); openAliceV146(); }
      else if (tries === 8 && typeof requireAuth === 'function') requireAuth();
      else if (tries > 240) clearInterval(wait);
    }, 500);
  }
})();
