/* Гимми 65 — вход и согласие, прямые ссылки на желания, лента для гостей. Права и данные проверяет сервер, как и раньше. */
(() => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  /* ---------- Вход и регистрация ---------- */
  openAuth = function () {
    modal({
      title: 'Вход в ГИММИ',
      body: `<p class="auth-lead-v65">Войди, чтобы публиковать желания, получать предложения продавцов и переписываться.</p>
<form onsubmit="authSubmit(event)" class="auth-form-v65">
<div class="fieldset"><label class="fieldlabel" for="authEmailV65">Электронная почта</label><input class="field" id="authEmailV65" name="email" type="email" required autocomplete="email" inputmode="email" placeholder="name@example.ru"></div>
<div class="fieldset"><label class="fieldlabel" for="authPasswordV65">Пароль</label><input class="field" id="authPasswordV65" name="password" type="password" minlength="6" required autocomplete="current-password" placeholder="Пароль"></div>
<button class="btn block" type="submit" name="action" value="login" data-main-action-v51>Войти</button>
<div class="auth-new-v65"><p><strong>Впервые в ГИММИ?</strong> Введи почту и придумай пароль выше — мы пришлём письмо для подтверждения.</p>
<label class="auth-consent-v65"><input type="checkbox" name="consent_terms"><span>Принимаю <a href="./terms.html" target="_blank" rel="noopener">пользовательское соглашение</a> и <a href="./rules.html" target="_blank" rel="noopener">правила площадки</a>; мне исполнилось 18 лет</span></label>
<label class="auth-consent-v65"><input type="checkbox" name="consent"><span>Даю согласие на обработку моих персональных данных на условиях <a href="./consent.html" target="_blank" rel="noopener">Согласия</a></span></label>
<p class="auth-policy-v157">Как мы обрабатываем данные — <a href="./privacy.html" target="_blank" rel="noopener">Политика обработки персональных данных</a></p>
<button class="btn ghost block" type="submit" name="action" value="signup">Создать аккаунт</button></div>
</form>
<button class="mini-link auth-forgot-v65" type="button" onclick="openPasswordRecoveryV29()">Забыли пароль?</button>`
    });
  };
  const authSubmitBase = authSubmit;
  authSubmit = function (event) {
    if (event.submitter?.value === 'signup') {
      const fields = event.target.elements;
      const missing = !fields.consent_terms?.checked
        ? fields.consent_terms
        : !fields.consent?.checked
          ? fields.consent
          : null;
      if (missing) {
        event.preventDefault();
        toast(
          missing.name === 'consent'
            ? 'Отметь согласие на обработку персональных данных'
            : 'Прими соглашение и правила площадки'
        );
        missing.focus();
        return;
      }
    }
    return authSubmitBase.apply(this, arguments);
  };

  /* ---------- Ссылка на желание ----------
     Гимми 140: ведёт на отдельную страницу желания wish/<id>/ (собирает build-seo.mjs) — у неё своё превью в мессенджерах:
     название, цена, город и фото. Кнопка на странице открывает желание в приложении. Пока страница нового желания
     не собрана, по этому же адресу 404.html сразу открывает желание в приложении. */
  function wishLink(id) {
    return new URL('wish/' + encodeURIComponent(id) + '/', location.origin + location.pathname.replace(/[^/]*$/, ''))
      .href;
  }
  window.publicWishLink = wishLink;
  shareWish = async function (id) {
    const wish = requests.find(item => item.id === id);
    if (!wish || wish.is_hidden || wish.status !== 'open' || !requestIsCurrent(wish))
      return toast('Ссылка доступна только для открытого желания');
    const link = wishLink(id);
    const title = 'Желание в ГИММИ';
    try {
      if (navigator.share) await navigator.share({ title, url: link });
      else if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(link);
        toast('Ссылка скопирована');
      } else gimmiCore.ask({ title: 'Ссылка на желание', value: link, readonly: true, ok: 'Закрыть', cancel: null });
    } catch (error) {
      if (error.name !== 'AbortError') toast('Не удалось поделиться ссылкой');
    }
  };
  async function openLinkedWish() {
    const id = new URLSearchParams(location.search).get('wish');
    if (!id || !UUID.test(id)) return;
    const clean = new URL(location.href);
    clean.searchParams.delete('wish');
    history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    /* Ждём первую загрузку ленты, затем при необходимости дозагружаем само желание. */
    for (let tries = 0; tries < 40 && !(db && requestsReadyV138); tries += 1)
      await new Promise(resolve => setTimeout(resolve, 250));
    if (!db) return;
    if (!requests.some(item => item.id === id)) {
      try {
        const stamp = accountStampV29();
        const { data } = await db.from('requests').select(requestSelectV164()).eq('id', id).maybeSingle();
        if (!accountCurrentV29(stamp)) return;
        if (data && !data.is_hidden) mergeRowsV138([data]);
      } catch {
        /* покажем понятное сообщение ниже */
      }
    }
    if (requests.some(item => item.id === id)) {
      navigate('catalog');
      showRequest(id);
    } else
      modal({
        title: 'Желание недоступно',
        body: `<p>Это желание закрыто, скрыто или удалено — открыть его по ссылке больше нельзя.</p>
<button class="btn block" type="button" data-main-action-v51 onclick="closeModal();navigate('catalog')">Смотреть другие желания</button>`
      });
  }

  /* ---------- Лента для гостей: объясняем раздел вместо окна входа ---------- */
  const loadSocialBase = loadSocialFeed;
  loadSocialFeed = function () {
    if (user) return loadSocialBase.apply(this, arguments);
    const host = $('socialContent');
    if (!host) return;
    host.innerHTML = `<section class="guest-v65"><h3>Лента сообщества</h3><p>Здесь покупатели и продавцы делятся находками, отзывами и историями сделок. Читать и публиковать могут участники ГИММИ.</p><ul><li>Публикации и Stories по твоим интересам</li><li>Сообщества по категориям</li><li>Реакции и обсуждения желаний</li></ul><button class="btn block" type="button" data-main-action-v51 onclick="openAuth()">Войти или создать аккаунт</button><button class="btn ghost block" type="button" onclick="navigate('catalog')">Смотреть желания без входа</button></section>`;
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', openLinkedWish);
  else openLinkedWish();
})();
