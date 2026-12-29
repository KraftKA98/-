/* Passwordless deletion: intent -> sign out locally -> fresh login -> explicit final confirmation. */
(() => {
  'use strict';
  const KEY = 'gimi_delete_intent_v133';
  const isUuid = x => typeof x === 'string' && /^[a-f0-9-]{36}$/i.test(x);
  let proof = null,
    checking = false,
    checkedSession = '',
    starting = false;
  const sessionId = token => {
    try {
      const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(part + '='.repeat((4 - (part.length % 4)) % 4))).session_id || '';
    } catch {
      return '';
    }
  };
  function pending() {
    try {
      const p = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (
        !p ||
        !isUuid(p.id) ||
        !isUuid(p.owner) ||
        !/^[a-f0-9]{64}$/.test(p.token || '') ||
        !Number.isFinite(Date.parse(p.expires_at))
      )
        return null;
      if (Date.parse(p.expires_at) <= Date.now()) {
        clear();
        return null;
      }
      return p;
    } catch {
      return null;
    }
  }
  function clear() {
    proof = null;
    checkedSession = '';
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* no storage */
    }
  }
  /* Новый аудит, п. 458: незаконченные сделки и споры — до подтверждения. Удалить можно и с ними. */
  const deals = () =>
    gimmiCore
      .lazy('deal-rules-v164.js', () => window.gimmiDealRules)
      .then(r => r.leaving())
      .catch(e => gimmiCore.report('leaving', 'deletion-reauth-v133', e));
  function confirmedForm() {
    if (!proof || proof.owner !== user?.id) return;
    modal({
      title: 'Удаление аккаунта',
      body: `<section data-delete-confirm-v133><p class="notice">Вход подтверждён. Удаление необратимо: аккаунт, связанные объявления, файлы и переписки будут удалены. У второй стороны незаконченной сделки останутся только название, сумма и дата — без твоего имени.</p><form data-delete-final-v133><label class="fieldset"><span class="fieldlabel">Введи слово УДАЛИТЬ</span><input class="field" name="confirmation" required autocomplete="off" pattern="УДАЛИТЬ"></label><label class="growth-check"><input type="checkbox" name="understood" required> Понимаю последствия и хочу навсегда удалить аккаунт</label><p role="alert" class="small"></p><button type="submit" class="btn warn block">Удалить аккаунт навсегда</button></form><button type="button" class="btn ghost block" data-delete-cancel-v133>Отмена</button></section>`
    });
    $('modal').querySelector('form').onsubmit = submit;
    void deals();
  }
  async function resume() {
    const p = pending();
    if (!p || !user || p.owner !== user.id || checking || proof) return false;
    checking = true;
    try {
      const { data } = await db.auth.getSession();
      const sid = sessionId(data?.session?.access_token || '');
      if (!sid || sid === p.original_session || sid === checkedSession || user?.id !== p.owner) return false;
      checkedSession = sid;
      const result = await deletionInvokeV31({ op: 'check_reauth', id: p.id, token: p.token });
      if (result?.verified === true && user?.id === p.owner && pending()?.id === p.id) {
        proof = p;
        confirmedForm();
        return true;
      }
    } catch (error) {
      if (user?.id === p.owner) toast(error.message);
    } finally {
      checking = false;
    }
    return false;
  }
  async function start(button) {
    if (starting || !requireAuth()) return;
    starting = true;
    button.disabled = true;
    const owner = user.id;
    try {
      const { data } = await db.auth.getSession();
      const original = sessionId(data?.session?.access_token || '');
      const challenge = await deletionInvokeV31({ op: 'challenge' });
      if (user?.id !== owner || !isUuid(challenge?.id) || !/^[a-f0-9]{64}$/.test(challenge.token || '') || !original)
        throw Error('Не удалось начать подтверждение. Повтори попытку.');
      const p = { ...challenge, owner, original_session: original };
      // Never sign out until the intent can survive the provider redirect.
      sessionStorage.setItem(KEY, JSON.stringify(p));
      proof = null;
      checkedSession = '';
      const { error } = await db.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setAccountV29(null);
      closeModal();
      openAuth();
      $('modal').querySelector('[data-auth-tab-v77="login"]')?.click();
      toast('Войди в тот же аккаунт. Затем подтверди удаление.');
    } catch (error) {
      toast(error.message || 'Не удалось начать подтверждение. Разреши хранение данных для этого сайта.');
    } finally {
      starting = false;
      if (button.isConnected) button.disabled = false;
    }
  }
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget,
      button = form.querySelector('[type=submit]'),
      p = proof;
    if (!p || p.owner !== user?.id || button.disabled || !form.reportValidity()) return;
    const f = new FormData(form);
    if (f.get('confirmation') !== 'УДАЛИТЬ' || f.get('understood') !== 'on') return;
    button.disabled = true;
    try {
      const result = await deletionInvokeV31({
        op: 'begin_reauthenticated',
        id: p.id,
        token: p.token,
        confirmation: 'УДАЛИТЬ'
      });
      if (user?.id !== p.owner || !form.isConnected) return;
      if (!result?.accepted || !isUuid(result.id) || !/^[a-f0-9]{64}$/.test(result.token || ''))
        throw Error('Не удалось получить подтверждение удаления.');
      deletionReceiptV31 = { id: result.id, token: result.token };
      try {
        for (const key of Object.keys(localStorage)) if (key.includes(p.owner)) localStorage.removeItem(key);
        localStorage.setItem('hochu_deletion_receipt_v31', JSON.stringify(deletionReceiptV31));
      } catch {
        /* Receipt remains in memory. */
      }
      clear();
      setAccountV29(null);
      try {
        await db.auth.signOut({ scope: 'local' });
      } catch {
        /* The server may already have revoked it. */
      }
      openDeletionProgressV31();
    } catch (error) {
      if (form.isConnected) form.querySelector('[role=alert]').textContent = gimmiCore.humanError(error.message);
    } finally {
      if (button.isConnected) button.disabled = false;
    }
  }
  const baseOpen = openAccountDeletionV31;
  openAccountDeletionV31 = function () {
    if (!requireAuth()) return;
    if (proof?.owner === user.id) return confirmedForm();
    const password = user.email && !/@login\.xn--c1akap\.xn--p1ai$/i.test(user.email);
    if (password) baseOpen();
    else
      modal({
        title: 'Удаление аккаунта',
        body: '<p class="notice">Для удаления сначала подтверди, что аккаунт принадлежит тебе. После нового входа потребуется отдельное подтверждение удаления.</p>'
      });
    const box = document.createElement('section');
    box.className = 'card';
    box.innerHTML = `<p class="small muted">${password ? 'Входишь без пароля? ' : ''}Подтверди новый вход тем же способом: по телефону или через VK ID. Вход в другой аккаунт не подтвердит удаление.</p><button type="button" class="btn ghost block" data-delete-start-v133>Подтвердить вход${password ? ' вместо пароля' : ''}</button>`;
    $('modal').append(box);
    void deals();
  };
  gimmiCore.hooks.on(
    'auth:opened',
    ({ dialog }) => {
      if (!pending()) return;
      const notice = document.createElement('section');
      notice.className = 'notice';
      notice.innerHTML =
        '<p>Подтверждение удаления: войди в тот же аккаунт. Сам вход ничего не удаляет.</p><button type="button" class="mini-link" data-delete-cancel-v133>Отменить удаление</button>';
      dialog.append(notice);
    },
    { order: 125, module: 'deletion-reauth-v133' }
  );
  /* ГИММИ 159 (AUDIT-023): подписчик refresh:done вместо обёртки refreshAll; следующие подписчики ждут возобновления удаления. */
  gimmiCore.hooks.on(
    'refresh:done',
    async () => {
      if (pending()) await resume();
    },
    { order: 130, module: 'deletion-reauth-v133' }
  );
  const baseLanding = deletionLandingV31;
  deletionLandingV31 = function () {
    if (baseLanding()) return true;
    if (pending()?.owner === user?.id && user) {
      void resume();
      return true;
    }
    return false;
  };
  document.addEventListener('click', event => {
    const startButton = event.target.closest?.('[data-delete-start-v133]');
    if (startButton) void start(startButton);
    if (event.target.closest?.('[data-delete-cancel-v133]')) {
      clear();
      closeModal();
    }
  });
})();
