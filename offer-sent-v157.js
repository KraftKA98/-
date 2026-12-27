/* ГИММИ 157.7 · CL2-UX-03: итог после отправки предложения.
   Вверху раздела «Чаты» — карточка: что произошло, мини-карточка предложения,
   «Открыть переписку» и «Найти ещё покупателей» (лента в той же категории).
   Карточка не перекрывает экран и закрывается кнопкой ×. Файл — по требованию (seller-offer-v164.js).
   Новый аудит, п. 501: имя ещё не указано — поле «Покупатель видит тебя как…»; нет подписки на раздел этого желания —
   выключенный переключатель «Сообщать о новых желаниях». Сохраняется сразу, чаты не перезагружаются. */
(() => {
  'use strict';
  const H = gimmiCore.html;
  gimmiCore.style('offer-sent-v164', `
.offer-sent-v157 form{margin:var(--g-space-3) 0}
.offer-sent-name-v164{display:flex;flex-wrap:wrap;gap:var(--g-space-2);margin-top:var(--g-space-2)}
.offer-sent-name-v164 .field{flex:1 1 150px;min-width:0;margin:0}
.offer-sent-name-v164 .btn{flex:none;width:auto}
.offer-sent-v157 [role=alert]{margin:var(--g-space-1) 0 0;color:var(--g-danger)}
.offer-sent-sub-v164{display:flex;align-items:center;gap:var(--g-space-3);min-height:52px;margin:var(--g-space-2) 0;cursor:pointer}
.offer-sent-sub-v164>span{display:grid}
.offer-sent-sub-v164>input{appearance:none;flex:none;position:relative;width:48px;height:28px;min-width:0;min-height:0;margin:0;padding:0;border:0;border-radius:var(--g-radius-pill);background:var(--g-line);cursor:pointer}
.offer-sent-sub-v164>input::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:var(--g-surface);box-shadow:var(--g-shadow-1)}
.offer-sent-sub-v164>input:checked{background:var(--g-pine)}
.offer-sent-sub-v164>input:checked::after{transform:translateX(20px)}
.offer-sent-sub-v164>input:focus-visible{outline:3px solid var(--g-sage);outline-offset:2px}`, 'screens');
  function paint({ requestId, offerId, price }) {
    const page = document.getElementById('inbox');
    if (!page) return;
    page.querySelector('.offer-sent-v157')?.remove();
    const r = (typeof requests !== 'undefined' ? requests : []).find(x => x.id === requestId);
    const box = document.createElement('section');
    box.className = 'card offer-sent-v157';
    box.setAttribute('role', 'status');
    const area = r && (categoryGroup(r.category)?.[1] || r.category), city = r?.city || '',
      ready = !area || subscriptions.some(s => s.enabled && [area, r.category].includes(s.category) && (!s.city || s.city === city));
    box.innerHTML = H`<div class="offer-sent-head-v157"><b>Предложение отправлено покупателю</b><button type="button" class="offer-sent-x-v157" data-action="offer-sent-close" aria-label="Закрыть итог">×</button></div>
      <p class="small muted">Обычно отвечают в течение дня. Ответ придёт сюда, в «Чаты», и в уведомления.</p>
      <div class="offer-sent-mini-v157"><span>${r?.title || 'Желание покупателя'}</span><b>${price != null && price !== '' ? gimmiCore.money(price) : ''}</b></div>
      ${window.gimmiName?.unset() ? H`<form data-action-submit="offer-sent-name"><label class="fieldlabel" for="offerSentName">Покупатель видит тебя как «${profile.display_name}»</label><div class="offer-sent-name-v164"><input class="field" id="offerSentName" name="name" maxlength="80" required autocomplete="nickname" placeholder="Имя или название магазина"><button class="btn" type="submit">Сохранить</button></div><p class="small" role="alert"></p></form>` : ''}
      ${ready ? '' : H`<label class="offer-sent-sub-v164"><input type="checkbox" role="switch" data-action-change="offer-sent-sub" data-area="${area}" data-city="${city}"><span><b>Сообщать о новых желаниях</b><small class="muted">${area}${city ? ', ' + city : ''}</small></span></label>`}
      <div class="offer-sent-acts-v157"><button type="button" class="btn" data-action="offer-sent-chat" data-offer="${offerId || ''}">Открыть переписку</button><button type="button" class="btn ghost" data-action="offer-sent-more" data-category="${r?.category || ''}">Найти ещё покупателей</button></div>`;
    const head = page.querySelector('h2');
    head ? head.after(box) : page.prepend(box);
  }
  gimmiCore.actions.on('offer-sent-name', async (form, e) => {
    e.preventDefault();
    const button = form.querySelector('[type=submit]'), name = form.elements.name.value.trim(), stamp = accountStampV29();
    if (button.disabled || !name) return;
    button.disabled = true;
    const error = await gimmiName.save(name);
    if (!accountCurrentV29(stamp) || !form.isConnected) return;
    button.disabled = false;
    if (error) form.querySelector('[role=alert]').textContent = gimmiCore.humanError(error);
    else form.outerHTML = String(H`<p role="status">Покупатель видит тебя как <b>${name}</b></p>`);
  });
  /* Включил — подписка действует, передумал — выключена. Запись не удаляем: у прежней подписки могут быть свои границы бюджета. */
  gimmiCore.actions.on('offer-sent-sub', async el => {
    const actor = user.id, on = el.checked, key = { seller_id: actor, category: el.dataset.area, city: el.dataset.city };
    el.disabled = true;
    const { error } = on ? await db.from('seller_subscriptions').upsert({ ...key, enabled: true }, { onConflict: 'seller_id,category,city' }) : await db.from('seller_subscriptions').update({ enabled: false }).match(key);
    if (user?.id !== actor) return;
    el.disabled = false;
    if (error) { el.checked = !on; toast(gimmiCore.humanError(error)); return; }
    toast(on ? 'Готово: напишем о новых желаниях' : 'Не будем сообщать');
    await loadSellerSubscriptions();
  });
  window.gimmiOfferSent = { paint };
  gimmiCore.actions.on('offer-sent-close', el => el.closest('.offer-sent-v157')?.remove());
  gimmiCore.actions.on('offer-sent-chat', async el => {
    const id = el.dataset.offer, same = gimmiCore.same();
    if (!offers.some(o => o.id === id)) { el.disabled = true; await refreshAll(); } // п. 715: предложение ещё не дочиталось
    if (!same()) return void (el.disabled = false);
    el.closest('.offer-sent-v157')?.remove();
    if (id && typeof openChat === 'function') openChat(id);
  });
  gimmiCore.actions.on('offer-sent-more', el => {
    const cat = el.dataset.category;
    el.closest('.offer-sent-v157')?.remove();
    // Лента каталога в той же категории — там похожие желания других покупателей.
    if (cat && typeof setCategory === 'function') setCategory(cat); else navigate('catalog');
  });
})();
