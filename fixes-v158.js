// ГИММИ 158 (AUDIT-3, партия 3): исправления сценариев без новых обёрток глобальных функций.
(() => {
  // AUDIT-029: «Опубликовать отзыв» включается только после выбора оценки.
  document.addEventListener('change', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.name !== 'rating') return;
    const form = input.closest('[data-review-v158]');
    const button = form?.querySelector('[type=submit]');
    if (button) button.disabled = false;
  });
})();

// AUDIT-033: на карточке предложения две равные кнопки — «Написать» (переписка до выбора) и «Выбрать продавца».
gimmiCore.actions.on('offer-write-v158', el => {
  try { if (typeof openChat === 'function') openChat(el.dataset.offer); }
  catch (e) { gimmiCore.report('offer-write', 'fixes-v158', e); }
});

// AUDIT-083: после публикации — поле «Хочу» пустое, в окне желания блок «Что дальше» с тремя действиями.
gimmiCore.hooks.on('request:published', ({ id }) => {
  try {
    const input = document.getElementById('wishInputV64'); if (input) input.value = '';
    const modalBox = document.getElementById('modal'); if (!modalBox || modalBox.querySelector('[data-published-v158]')) return;
    const box = document.createElement('section');
    box.className = 'published-v158'; box.dataset.publishedV158 = ''; box.setAttribute('role', 'status');
    const pushAsk = typeof Notification !== 'undefined' && Notification.permission === 'default' && typeof gimiPushOfferV67 === 'function';
    box.innerHTML = gimmiCore.html`<strong>Готово! Продавцы уже видят твоё желание</strong>
      <p class="small muted">Предложения придут сюда и в «Уведомления». Сравнить их и написать продавцу можно в этом окне.</p>
      <div class="published-acts-v158">${pushAsk ? gimmiCore.html`<button type="button" class="btn" data-action="published-push-v158">Включить уведомления</button>` : ''}<button type="button" class="btn ghost" data-action="published-share-v158" data-id="${id}">Поделиться</button><button type="button" class="btn ghost" data-action="published-close-v158">Понятно</button></div>`;
    modalBox.prepend(box);
  } catch (e) { gimmiCore.report('published', 'fixes-v158', e); }
});
gimmiCore.actions.on('published-push-v158', el => { try { gimiPushOfferV67(); el.closest('[data-published-v158]')?.remove(); } catch (e) { gimmiCore.report('published-push', 'fixes-v158', e); } });
gimmiCore.actions.on('published-share-v158', el => { try { shareWish(el.dataset.id); } catch (e) { gimmiCore.report('published-share', 'fixes-v158', e); } });
gimmiCore.actions.on('published-close-v158', el => el.closest('[data-published-v158]')?.remove());

// AUDIT-099: показать или скрыть пароль; ошибка под полем исчезает, как только пароль исправляют.
gimmiCore.actions.on('password-eye-v158', el => {
  const input = el.parentElement?.querySelector('input'); if (!input) return;
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  el.setAttribute('aria-pressed', String(show)); el.setAttribute('aria-label', show ? 'Скрыть пароль' : 'Показать пароль');
});
document.addEventListener('input', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.id !== 'authPasswordV158' || !input.hasAttribute('aria-invalid')) return;
  input.removeAttribute('aria-invalid');
  const note = document.getElementById('authErrorV158'); if (note) note.hidden = true;
});

// ГИММИ 158 (AUDIT-3, партия 7)
// AUDIT-139: ярлыки установленного приложения — «Новое желание» (./?go=wish) и «Чаты» (./?go=chats).
window.addEventListener('load', () => {
  try {
    const params = new URLSearchParams(location.search), go = params.get('go');
    if (go !== 'wish' && go !== 'chats') return;
    params.delete('go');
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    if (typeof navigate !== 'function') return;
    if (go === 'chats') { navigate('inbox'); return; }
    navigate('home');
    const input = document.getElementById('wishInputV64');
    input?.scrollIntoView({ block: 'center' }); input?.focus({ preventScroll: true });
  } catch (e) { gimmiCore.report('shortcut', 'fixes-v158', e); }
});
