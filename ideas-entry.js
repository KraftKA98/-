// Profile and notice entry points are synchronous. Load the editor and voting only on intent.
(() => {
  const me = () => (typeof user !== 'undefined' && user ? user.id : null);
  const safe = esc;
  const launch =
    method =>
    async (...args) => {
      const stamp = accountStampV29(),
        active = document.activeElement;
      const visible = () => document.getElementById('overlay')?.classList.contains('show');
      let loading = null;
      if (method === 'open') {
        // Mount synchronously. Closing this view cancels its pending continuation.
        enterViewV50('ideas', () => window.gimiIdeasV126.open());
        modal({
          title: 'Идеи для ГИММИ',
          body: '<p data-ideas-loading role="status" class="loader">Загрузка идей…</p>'
        });
        loading = document.querySelector('#modal [data-ideas-loading]');
        if (!loading) return;
      }
      const current = () => accountCurrentV29(stamp) && (!loading || (loading.isConnected && visible()));
      try {
        await lazyScriptV138('ideas-v126.js');
      } catch {
        if (!current()) return;
        if (!loading) return toast('Не удалось загрузить идеи. Повтори попытку.');
        loading.classList.remove('loader');
        loading.textContent = 'Не удалось загрузить идеи. ';
        const button = document.createElement('button');
        button.className = 'btn ghost';
        button.textContent = 'Повторить';
        button.onclick = () => window.gimiIdeasV126.open();
        loading.append(button);
        return;
      }
      if (current() && window.gimiIdeasV126 !== entry)
        return window.gimiIdeasV126[method](...(loading ? [active] : args));
    };
  const entry = {
    open: launch('open'),
    openIdea: launch('openIdea'),
    openForm: launch('openForm'),
    openNotice: launch('openNotice')
  };
  window.gimiIdeasV126 = entry;
  try {
    if (sessionStorage.getItem('gimi_ideas_return_v126')) lazyScriptV138('ideas-v126.js').catch(() => {});
  } catch {
    /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
  }
  if (typeof notificationActionMarkup === 'function') {
    const base = notificationActionMarkup;
    notificationActionMarkup = function (notice) {
      if (notice && !notice.offer_id && !notice.request_id && /^Идеи для (Гимм?и|ГИММИ)/.test(notice.title || ''))
        return `<button class="btn ghost" data-on-click="gimiIdeasV126.openNotice('${safe(notice.id)}')">Открыть идею</button>`;
      return base.apply(this, arguments);
    };
  }

  /* ---------- Вход в раздел: профиль (основное место) ---------- */
  const ENTRY = 'Идеи для ГИММИ';
  if (typeof compactProfileV30 === 'function') {
    const base = compactProfileV30;
    compactProfileV30 = function (btn) {
      const html = base.apply(this, arguments);
      try {
        if (typeof html !== 'string' || html.includes('data-ideas-entry-v126')) return html;
        const mine = btn(ENTRY, 'gimiIdeasV126.open()').replace('<button ', '<button data-ideas-entry-v126 ');
        const at = html.indexOf('</div>');
        return html.startsWith('<div class="profile-shortcuts">') && at > 0
          ? html.slice(0, at) + mine + html.slice(at)
          : mine + html;
      } catch {
        return html;
      }
    };
  }
  /* Гость: в профиле нет кабинета, но опубликованные идеи можно читать без входа. */
  if (typeof renderProfile === 'function') {
    const base = renderProfile;
    renderProfile = function () {
      const result = base.apply(this, arguments);
      try {
        const host = document.getElementById('profileContent');
        if (
          host &&
          !me() &&
          typeof configured !== 'undefined' &&
          configured &&
          !host.querySelector('[data-ideas-guest-v126]')
        ) {
          host.insertAdjacentHTML(
            'beforeend',
            `<div class="card ideas-guest-v126" data-ideas-guest-v126><h3>Идеи для ГИММИ</h3><p class="muted">Посмотри, что предлагают улучшить другие. Читать можно без входа; чтобы предложить идею или проголосовать, понадобится аккаунт.</p><button type="button" class="btn ghost block" data-ideas-entry-v126 data-on-click="gimiIdeasV126.open()">${ENTRY}</button></div>`
          );
        }
      } catch {
        /* профиль без дополнительной кнопки */
      }
      return result;
    };
  }
  /* В поддержке — только указатель на раздел: предложения по развитию собираются в одном месте. */
  if (typeof openSupportV30 === 'function') {
    const base = openSupportV30;
    openSupportV30 = async function (staff) {
      const result = await base.apply(this, arguments);
      try {
        const host = result?.host;
        if (host?.isConnected && !staff && me() === result.actor && !host.querySelector('[data-ideas-pointer-v126]')) {
          const link = document.createElement('button');
          link.type = 'button';
          link.className = 'mini-link';
          link.dataset.ideasPointerV126 = '';
          link.textContent = 'Есть предложение, как улучшить ГИММИ? Раздел «Идеи для ГИММИ»';
          link.addEventListener('click', () => window.gimiIdeasV126.open());
          host.append(link);
        }
      } catch {
        /* поддержка без указателя */
      }
      return result;
    };
  }
})();
