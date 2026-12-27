/* ГИММИ 164 · Страница человека (новый аудит, пп. 644 и 654; прежде — CL2-DES-10 в user-page.js): строка доверия под именем,
   категории, что открыто сейчас и отзывы двумя частями — «Как о покупателе» и «Как о продавце». Репутации не складываются:
   у каждой подпись, чья она. Данные — агрегаты gimmi_person_v157, публичный профиль продавца и «История покупателя»
   (права те же: только вошедшему); цены и названия чужих желаний не показываются.
   Загружается при открытии страницы человека (user-page.js → gimmiCore.lazy). */
(() => {
  if (window.gimmiPerson) return;
  const C = gimmiCore,
    H = C.html,
    num = v => Math.max(0, Number(v) || 0),
    KIND = { company: 'Проверенная компания', ip: 'Проверенный ИП', self: 'Проверенный самозанятый' };

  /* p — публичный профиль продавца (false, если человек ничего не предлагал), b — «История покупателя» (undefined — не ответила). */
  function trust(p, b, d) {
    const since = d?.since ? new Date(d.since) : null,
      bought = num(b?.completed),
      sold = num(p.completed_deals);
    return [
      p && (KIND[p.seller_status] || (p.seller_type === 'business' ? 'Компания' : 'Частное лицо')),
      since && !Number.isNaN(+since)
        ? 'на ГИММИ с ' + since.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^\d+\s/, '')
        : '',
      bought && C.plural(bought, 'покупка завершена', 'покупки завершены', 'покупок завершено'),
      sold && C.plural(sold, 'продажа завершена', 'продажи завершены', 'продаж завершено'),
      /* «Без сделок» — только когда известно, что нет ни покупок, ни продаж. */
      !bought && !sold && b ? 'пока без сделок' : '',
      responseTextV157(d?.response_min)
    ]
      .filter(Boolean)
      .map(x => x.replace(/^(\d+) /, '$1\u00a0')) // число не отрывается от слова
      .join(' · ');
  }
  function side(title, count, average, reviews) {
    const n = num(count),
      list = (Array.isArray(reviews) ? reviews : [])
        .filter(r => r.counted !== false && String(r.comment || '').trim())
        .slice(0, 3);
    return H`<p class="person-side-v164"><b>${title}</b> — ${n ? `${Number(average).toFixed(1).replace('.', ',')} · ${n} ${reviewWordV47(n)}` : 'пока нет'}</p>${list.map(r => H`<blockquote class="person-review-v157"><b>${'★'.repeat(Math.max(1, Math.min(5, num(r.rating))))}</b> ${String(r.comment).slice(0, 240)}</blockquote>`)}`;
  }
  async function paint(panel, id, p, b) {
    const slot = panel.querySelector('[data-person-v157]'),
      name = panel.querySelector('.user-identity-v48');
    if (!slot || !name || slot.dataset.ready) return;
    slot.dataset.ready = '1';
    const stamp = accountStampV29(),
      d = await C.rpc('gimmi_person_v157', { p_user_id: id }, { module: 'person-v164' }).catch(e => void C.report('person', 'person-v164', e));
    if (!accountCurrentV29(stamp) || !slot.isConnected) return;
    if (!p.avatar_path) setUserAvatarV48(name, d?.avatar_path); // у того, кто только покупает, профиля продавца нет
    const line = document.createElement('p'),
      cats = Array.isArray(d?.categories) ? d.categories : [],
      now = [
        num(d?.active_offers) && C.plural(num(d.active_offers), 'активное предложение', 'активных предложения', 'активных предложений'),
        num(d?.open_wishes) && C.plural(num(d.open_wishes), 'открытое желание', 'открытых желания', 'открытых желаний')
      ].filter(Boolean);
    line.className = 'trust-line-v157';
    line.textContent = trust(p, b, d);
    if (line.textContent) name.after(line);
    slot.innerHTML = String(
      H`${cats.length ? H`<section><h4>Категории</h4><p class="person-cats-v157">${cats.map(c => H`<span class="chip">${c}</span>`)}</p></section>` : ''}${now.length ? H`<section><h4>Сейчас</h4><p>${now.join(' · ')}</p></section>` : ''}<section data-person-reviews><h4>Отзывы</h4>${b ? side('Как о покупателе', b.review_count, b.rating, b.reviews) : ''}${side('Как о продавце', p.review_count, p.average_rating, p.recent_reviews)}</section>`
    );
  }
  window.gimmiPerson = { paint };
})();
