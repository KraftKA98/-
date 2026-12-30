/* ГИММИ 164 (новый аудит, п. 455): окно «Изменить предложение» — по требованию (seller-offer-v164.js).
   Те же поля, что в форме предложения: цена, описание, срок и условия. Единица цены (если уже указана), фото, наличие и отметка «альтернатива»
   здесь не меняются: наличие — кнопкой «Изменить наличие». Строки условий, которых в форме нет, остаются как были. */
(() => {
  'use strict';
  const C = gimmiCore, H = C.html;
  const LABELS = { piece: 'Цена за штуку, ₽', kit: 'Цена за комплект, ₽', hour: 'Ставка за час, ₽', job: 'Цена за всю работу, ₽' };
  const UNITS = { goods: ['piece', 'job'], work: ['job', 'hour', 'piece'] }; // комплекту нужен состав — его указывают в новом предложении
  const fromChat = new WeakMap();
  const body = text => String(text || '').startsWith('Условия предложения:\n') ? text.split('\n\n').slice(1).join('\n\n') : String(text || '');
  const infoOf = (o, r) => gimiPriceUnitV122.parse(o.price, o.description, quantityForV55(r));

  /* field — поле, которое надо дополнить: кнопка «Добавить» в своём предложении (аудит 116, п. 666). */
  async function open(id, chat, field) {
    const same = gimmiCore.same();
    if (!tradeOfferMetaV55.has(id)) await hydrateTradeOffersV55(offers.filter(x => x.id === id)); // срок и число правок
    if (!same()) return;
    const o = offers.find(x => x.id === id), r = o && requests.find(x => x.id === o.request_id);
    if (!r) return toast('Предложение недоступно');
    enterViewV50('offer-edit:' + id, () => open(id, chat, field));
    const i = infoOf(o, r), used = tradeOfferMetaV55.get(id)?.edit?.used || 0, until = o.valid_until || tradeOfferMetaV55.get(id)?.valid_until;
    const fixed = i.count > 1 ? ` × ${i.count} шт.` : i.hours ? ` × ${i.hours} ч` : '';
    modal({
      title: 'Изменить предложение',
      body: String(H`<p class="muted">${r.title} · бюджет ${C.money(r.budget)}</p>
        <form data-action-submit="offer-edit-save" data-offer="${id}">
        <div class="fieldset"><label class="fieldlabel" for="offerEditPrice">${LABELS[i.unit] || 'Твоя цена, ₽'}</label><input class="field" id="offerEditPrice" type="number" name="price" min="0.01" max="1000000000" step="0.01" required><span class="small muted" data-offer-edit-total role="status"></span></div>
        ${i.declared || i.lot || quantityForV55(r) > 1 ? '' : H`<div class="fieldset"><label class="fieldlabel" for="offerEditUnit">За что цена</label><select class="field" id="offerEditUnit" name="edit_unit"><option value="">Не указано</option>${UNITS[offerGoodsCategory(r.category) ? 'goods' : 'work'].map(x => H`<option value="${x}">${gimiPriceUnitV122.UNITS[x]}</option>`)}</select></div>`}
        ${!offerGoodsCategory(r.category) && ['hour','job'].includes(i.unit) ? H`<label class="fieldset"><span class="fieldlabel">Предполагаемая длительность работы, ч</span><input class="field" name="offer_unit_duration" type="number" inputmode="decimal" min="0.5" max="10000" step="0.5" value="${i.duration ?? ''}"><span class="small muted">Необязательно, не меняет согласованные часы и цену.</span></label>` : ''}
        <div class="fieldset"><label class="fieldlabel" for="offerEditText">Что предлагаешь?</label><textarea class="field" id="offerEditText" name="description" minlength="4" maxlength="2000" required>${body(o.description)}</textarea></div>
        <details class="terms-fold-v87"><summary>Срок и условия</summary>${H.raw(offerTermsMarkup(r.category))}${H.raw(offerExpiryFormV55())}</details>
        <p class="small muted">Покупатель увидит «было → стало» и уведомление. Правка ${used + 1} из 5; после выбора условия меняются только с его согласия.</p>
        <button type="submit" class="btn block">Сохранить изменения</button></form>`)
    });
    const form = document.querySelector('#modal form[data-action-submit="offer-edit-save"]'), f = form.elements;
    fromChat.set(form, chat);
    f.price.value = String((i.rateKop ?? Math.round(o.price * 100)) / 100);
    /* Условия: сначала поле, от которого зависят остальные, потом они. */
    const terms = offerTerms(o);
    for (const key of ['delivery', 'warranty', 'shipping', 'shipping_cost', 'warranty_months', 'condition', 'handover', 'handover_days']) {
      if (terms[key] && f['offer_' + key]) f['offer_' + key].value = terms[key];
      syncOfferTermFields(form);
    }
    if (f.offer_availability) f.offer_availability.closest('.fieldset').hidden = f.offer_availability.disabled = true;
    if (until && Date.parse(until) > Date.now()) f.valid_until.value = f.valid_until.dataset.was = localDateTimeV55(until);
    else if (until) f.valid_until.closest('label').insertAdjacentHTML('beforeend', '<span class="small">Прежний срок вышел: укажи новый или оставь поле пустым.</span>');
    form.dataset.until = until || '';
    const total = () => {
      let text = '';
      try { if (fixed) text = 'Итого: ' + C.money(planOf(form, o, r).priceKop / 100) + ' (' + fixed.slice(3) + ')'; } catch { /* ignore: цена ещё не дописана */ }
      form.querySelector('[data-offer-edit-total]').textContent = text;
    };
    form.addEventListener('input', total);
    total();
    if (field && f[field]) {
      const fold = f[field].closest('details');
      if (fold) fold.open = true;
      f[field].focus();
      f[field].scrollIntoView({ block: 'center' });
    }
  }
  function planOf(form, o, r) {
    const i = infoOf(o, r), price = form.elements.price.value;
    if (!i.declared || i.error) {
      if (!(Number(price) > 0)) throw Error('Укажи цену');
      if (!form.elements.edit_unit?.value) return { priceKop: Math.round(Number(price) * 100), lines: [] };
    }
    const plan = gimiPriceUnitV122.compose({ unit: i.unit || form.elements.edit_unit?.value, unitPrice: price, count: i.count, hours: i.hours ?? '', duration: form.elements.offer_unit_duration?.value ?? i.duration, kit: i.kit, quantity: i.count || 1, extras: i.extras || '', extrasCost: i.extrasKop == null ? '' : i.extrasKop / 100 });
    if (plan.error) throw Error(plan.error);
    if (form.elements.offer_unit_duration && plan.duration == null) plan.lines.push([gimiPriceUnitV122.LABELS.duration, null]);
    return plan;
  }
  /* Новый текст: прежний блок условий с заменёнными строками и новое описание. */
  function textOf(form, o, r, plan) {
    const f = new FormData(form), terms = offerTerms({ description: offerDescription(f, r.category) }), was = offerTerms(o),
      head = gimiPriceUnitV122.block(o.description), text = String(f.get('description')).trim();
    const pairs = Object.entries(offerTermLabels)
      .filter(([key, label]) => key !== 'availability' && (terms[key] || was[key] || !head.some(x => x.startsWith(label + ':'))))
      .map(([key, label]) => [label, terms[key] || null]);
    const out = gimiPriceUnitV122.setLines(head.length ? head.join('\n') + '\n\n' + text : text, [...pairs, ...plan.lines]);
    if (out.length > 2000) throw Error('Сократи описание и условия: вместе допускается 2000 символов');
    return out;
  }
  async function save(form) {
    const o = offers.find(x => x.id === form.dataset.offer), r = o && requests.find(x => x.id === o.request_id), same = gimmiCore.same();
    if (!r || !form.reportValidity() || !startAction('offer-edit:' + o.id)) return;
    const busy = beginSubmitV52(form, 'Сохраняем…');
    try {
      const plan = planOf(form, o, r), field = form.elements.valid_until, price = plan.priceKop / 100, kept = tradeOfferMetaV55.get(o.id)?.hold;
      /* Аудит 116, п. 710: «Придержу» — это прежняя цена. Дороже — с подтверждением; снизить можно как раньше. */
      const sure = text => C.ask({ title: 'Поднять цену?', text: text + ' Покупатель узнает об этом вместе с новой ценой и сможет попросить снова.', input: false, ok: 'Поднять цену' });
      let drop = false;
      if (price > o.price && kept?.answer && Date.parse(kept.until) > Date.now()) {
        drop = await sure(`Ты обещал держать предложение до ${C.until(kept.until).replace(/ · .*|сегодня, /g, '')} — обещание снимется.`);
        if (!drop || !same()) return;
      }
      const send = () => C.rpc('gimmi_offer_edit', {
        p_offer: o.id,
        p_data: {
          price,
          description: textOf(form, o, r, plan),
          valid_until: field.value && field.value === field.dataset.was ? form.dataset.until : offerExpiryValueV55(form),
          expected_price: o.price,
          expected_description: o.description,
          drop_hold: drop,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone
        }
      }, { retry: 0, module: 'offer-edit-v164' });
      let res;
      try { res = await send(); } catch (e) {
        if (e?.hint !== 'hold_confirm') throw e; // обещание дали с другого экрана — спрашиваем словами сервера
        drop = await sure(String(e.message).replace(/ Подтверди.*$/, '') + '.');
        if (!drop || !same()) return;
        res = await send();
      }
      if (!same()) return;
      const chat = fromChat.get(form);
      closeModal();
      toast(res.changed ? 'Предложение изменено. Покупатель увидит, что поменялось' : 'Ничего не изменилось');
      const here = gimmiCore.same(); // п. 715: сообщение сразу, переписка — если человек никуда не ушёл
      await refreshAll();
      await hydrateTradeOffersV55(offers.filter(x => x.id === o.id));
      if (chat && here()) void openChat(o.id);
    } catch (e) {
      if (same()) failSubmitV52(form, C.humanError(e));
      if (e.code === '40001') void refreshAll();
    } finally {
      endSubmitV52(busy, true);
      endAction('offer-edit:' + o.id);
    }
  }
  C.actions.on('offer-edit-save', (el, e) => { e.preventDefault(); void save(el); });
  /* Аудит 164.3.117, п. 759: снять предложение, пока не выбрали. Первое нажатие спрашивает причину, она же — подтверждение. */
  async function off(id, why, button) {
    if (!why) {
      const r = requests.find(x => x.id === offers.find(o => o.id === id)?.request_id);
      const reason = (key, text) => H`<button type="button" class="btn block" data-action="offer-off" data-offer="${id}" data-why="${key}">${text}</button>`;
      return modal({ title: 'Снять предложение?', body: String(H`<p>${r?.title}</p>
        <p class="small muted">Покупатель не сможет его выбрать и получит уведомление. Переписка останется. Вернуть предложение можно, пока желание открыто.</p>
        ${reason('sold', 'Товар уже продан')}${reason('changed', 'Передумал')}`) });
    }
    const same = C.same();
    button.disabled = true;
    try {
      await C.rpc('gimmi_offer_withdraw', { p_offer_id: id, p_reason: why }, { retry: 0, module: 'offer-edit-v164' });
      if (same()) closeModal();
      toast('Предложение снято. Покупатель узнает об этом');
      const o = offers.find(o => o.id === id);
      if (o) { wishActivityV32.delete(o.request_id); await hydrateTradeOffersV55([o]); scheduleWishActivityV32(); void loadAuctionPanel(o.request_id); }
      renderTradeOffersV55();
      document.dispatchEvent(new Event('gimmi:states')); // лист предложения и «Мои предложения» — заново
    } finally { button.disabled = false; }
  }
  // 933: повторное предложение — редкая операция, загружается вместе с редактором.
  const reuseRpc=(action,id,target=null)=>C.rpc('gimmi_reoffer',{p_action:action,p_offer:id,p_target:target},{retry:0,module:'offer-edit-v164'});
  const reofferSold = new Set(), reofferReady = new Set(), reuseChecked = new Map();
  const reuseKey = id => (user?.id || '') + ':' + id;
  const reuseButton = (id, verified = false) => !id || reofferSold.has(reuseKey(id)) || verified && !reofferReady.has(reuseKey(id)) ? '' :
    H`<button type="button" class="g-btn g-btn--ghost g-btn--s" data-action="offer-reuse" data-offer="${id}">Вещь ещё есть?</button>`.toString();
  async function reuseRefresh(ids) {
    const stamp = accountStampV29(), pending = [...new Set(ids)].filter(id => !reofferSold.has(reuseKey(id)) && (reuseChecked.get(reuseKey(id))||0)<Date.now()-30000).slice(0,100);
    if (!pending.length) return false;
    pending.forEach(id=>reuseChecked.set(reuseKey(id),Date.now()));
    const { data,error } = await db.rpc('gimmi_reoffer_ready',{p_offers:pending});
    if (error || !accountCurrentV29(stamp)) return false;
    const allowed=new Set(data||[]);let changed=false;
    for (const id of pending) { const key=reuseKey(id), was=reofferReady.has(key); if(allowed.has(id))reofferReady.add(key);else reofferReady.delete(key);changed ||= was!==allowed.has(id); }
    return changed;
  }
  function hideReuse(id) {
    reofferSold.add(reuseKey(id)); reofferReady.delete(reuseKey(id));
    document.querySelectorAll('[data-action="offer-reuse"][data-offer="'+CSS.escape(id)+'"]').forEach(el=>el.remove());
  }
  const reuseCandidate=n=>n.offer_id&&/^(Покупатель выбрал другое предложение|Сделка отменена|Появилось желание для твоей вещи|Есть ещё такая вещь\?)$/.test(n.title||'');
  const reuseNotice=n=>reuseCandidate(n)?reuseButton(n.offer_id,true):'';
  async function reuseNotices(rows,host){
    if(await reuseRefresh(rows.filter(reuseCandidate).map(n=>n.offer_id))&&host.isConnected)renderNotificationsV36();
  }
  C.hooks.on('offer:sent',x=>{if(x.reofferSource)void reuseRpc('record',x.reofferSource,x.offerId).catch(e=>C.report('offer-reuse-record','offer-edit-v164',e));});
  document.addEventListener('gimmi:account',()=>{reofferReady.clear();reofferSold.clear();reuseChecked.clear();});
  async function reuseOpen(from) {
    const id=from.dataset.offer;
    const stamp=accountStampV29(), data=await reuseRpc('state',id);
    if(!accountCurrentV29(stamp)||!from.isConnected)return;
    if(data.state==='sold'){hideReuse(id);return toast('Эта вещь отмечена как проданная');}
    modal({ title:'Вещь ещё есть?', body: H`<p>Если она осталась у тебя, найдём другие желания. Отправки без твоего подтверждения не будет.</p><div class="row"><button type="button" class="btn" data-action="offer-reuse-find" data-offer="${id}">Да</button><button type="button" class="btn ghost" data-action="offer-reuse-sold" data-offer="${id}">Уже продал</button></div>`.toString() });
  }
  async function reuseFind(el) {
    const id=el.dataset.offer, stamp=accountStampV29(), data=await reuseRpc('find',id);
    if(!accountCurrentV29(stamp)||!el.isConnected)return;
    if(data.state==='sold'){hideReuse(id);closeModal();return;}
    const rows=data.items || [];
    modal({ title:'Кому ещё подойдёт вещь', body:H`${rows.length?H`<ul class="offer-gaps-v164">${rows.map(r=>H`<li><span><b>${r.title}</b><br><span class="small muted">Похожее название · ${r.city} · до ${C.money(r.budget)}</span></span><button type="button" class="g-btn g-btn--primary g-btn--s" data-action="offer-reuse-draft" data-offer="${id}" data-target="${r.id}">Предложить</button></li>`)}</ul>`:H`<p>Подходящих открытых желаний сейчас нет.</p><button class="btn block" type="button" data-action="offer-reuse-watch" data-offer="${id}">Сказать, когда появятся (60 дней)</button>`}`.toString() });
  }
  async function reuseDraft(el) {
    const id=el.dataset.offer,target=el.dataset.target,stamp=accountStampV29(), actor=user.id;
    const draft=await reuseRpc('draft',id,target);
    if(!accountCurrentV29(stamp)||!el.isConnected)return;
    const {data:r,error}=await db.from('requests').select('*').eq('id',target).maybeSingle();
    if(error||!r)throw error||Error('Желание недоступно');
    if(!accountCurrentV29(stamp)||!el.isConnected)return;
    const paths=draft.photos||[];
    if(paths.length>5)throw Error('В исходном предложении слишком много фото');
    const files=await Promise.all(paths.map(async path=>{
      if(!path.startsWith(actor+'/'+id+'/'))throw Error('Фото недоступно');
      const {data:blob,error}=await db.storage.from('hochu-offer-images').download(path);
      if(error||!blob)throw error||Error('Не удалось получить фото');
      const file=new File([blob],path.split('/').pop(),{type:blob.type});
      validateImage(file,5);
      return file;
    }));
    if(!accountCurrentV29(stamp)||!el.isConnected)return;
    if(!requests.some(x=>x.id===target))requests.push(r);
    openOffer(target);
    const form=document.querySelector('#modal form[data-recover="offer-'+CSS.escape(target)+'"]');
    if(!form)return;
    const f=form.elements,i=gimiPriceUnitV122.parse(draft.price,draft.description),t=offerTerms(draft);
    const put=(name,value)=>{if(f[name]&&value!=null)f[name].value=String(value);};
    put('description',String(draft.description||'').startsWith('Условия предложения:\n')?draft.description.split('\n\n').slice(1).join('\n\n'):draft.description);
    if(i.declared&&!i.error){ put('offer_unit',i.unit);f.offer_unit?.dispatchEvent(new Event('change',{bubbles:true}));put('offer_unit_count',i.count);put('offer_unit_kit',i.kit);put('offer_unit_hours',i.hours);put('offer_unit_duration',i.duration);put('offer_extras',i.extras);put('price_extras',i.extrasKop==null?null:i.extrasKop/100); }
    put('price',i.declared&&!i.error&&i.rateKop!=null?i.rateKop/100:draft.price);
    for(const key of ['availability','condition','delivery','shipping','shipping_cost','handover','handover_days','warranty','warranty_months']){
      put('offer_'+key,t[key]);syncOfferTermFields(form);
    }
    for(const input of [f.price,f.description,f.offer_unit].filter(Boolean)) input.dispatchEvent(new Event('input',{bubbles:true}));
    if(files.length){
      const transfer=new DataTransfer();files.forEach(file=>transfer.items.add(file));
      f.photos.files=transfer.files;f.photos.dispatchEvent(new Event('change',{bubbles:true}));
      if(!form.offerMediaV54)chooseOfferPhotosV54(f.photos);
    }
    form.dataset.reofferSource=id;
    const note=document.createElement('p');note.className='small muted';note.textContent='Данные прошлого предложения перенесены. Проверь цену, описание, доставку и фотографии перед отправкой.';
    form.prepend(note);
  }
  const reuseAction=work=>el=>{el.disabled=true;void work(el).catch(e=>{C.report('offer-reuse','offer-edit-v164',e);toast(C.humanError(e));}).finally(()=>{el.disabled=false;});};
  C.actions.on('offer-reuse',reuseAction(reuseOpen));
  C.actions.on('offer-reuse-find',reuseAction(reuseFind));
  C.actions.on('offer-reuse-draft',reuseAction(reuseDraft));
  C.actions.on('offer-reuse-sold',reuseAction(async el=>{const stamp=accountStampV29();await reuseRpc('sold',el.dataset.offer);if(accountCurrentV29(stamp)&&el.isConnected){const id=el.dataset.offer;hideReuse(id);closeModal();offerUndoV57('Больше не будем спрашивать об этой вещи',async()=>{await reuseRpc('undo',id);if(!accountCurrentV29(stamp))return;const key=reuseKey(id);reofferSold.delete(key);reuseChecked.delete(key);await reuseRefresh([id]);if(accountCurrentV29(stamp))renderNotificationsV36();});}}));
  C.actions.on('offer-reuse-watch',reuseAction(async el=>{const stamp=accountStampV29();await reuseRpc('watch',el.dataset.offer);if(accountCurrentV29(stamp)&&el.isConnected){closeModal();toast('Сообщим о подходящих желаниях в течение 60 дней');}}));
  window.gimmiOfferEdit = { open, off, reuseOpen, reuseButton, reuseRefresh, reuseNotice, reuseNotices };
})();
