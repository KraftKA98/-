let wishPreviewV42 = null;
function previewFingerprintV42(form, state) {
  return JSON.stringify({
    fields: [...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v : [v.name, v.size, v.type]]),
    keep: state.keep,
    files: state.files.map(x => [x.file.name, x.file.size, x.file.lastModified])
  });
}
const submitRequestBaseV42 = submitRequestEditor;
submitRequestEditor = async function (event) {
  if (requestEditorState?.editing) return submitRequestBaseV42(event);
  event.preventDefault();
  if (!requireAuth()) return;
  const form = event.target,
    state = requestEditorState;
  if (!state || state.busy || wishPreviewV42?.form === form) return;
  if (!form.reportValidity()) return;
  /* аудит 119, п. 805: связь оборвалась и в форме ничего не меняли — «Повторить отправку» отправляет сразу, без второго предпросмотра */
  if (form.querySelector('[data-submit-feedback-v52=lost]') && state.sentV164 === previewFingerprintV42(form, state)) return submitRequestBaseV42(event);
  try {
    const f = new FormData(form),
      record = {
        title: String(f.get('title') || '').trim(),
        city: String(f.get('city') || '').trim(),
        budget: gimiPriceUnitV122.wishBudget(f),
        quantity: Number(f.get('quantity') || 1),
        category: String(f.get('category') || ''),
        description: requestDescription(f, String(f.get('category') || ''))
      };
    validateRequestRecord(record, null);
    const days = Number(f.get('valid_for_days') || 30);
    if (![7, 14, 30, 90].includes(days)) throw Error('Проверь срок актуальности');
    const children = [...form.children].map(el => [el, el.hidden]);
    const images = [...form.querySelectorAll('.request-photo-draft img')].map(img => img.src);
    const box = document.createElement('section');
    box.className = 'wish-preview-v42';
    box.id = 'wishPreviewV42';
    box.tabIndex = -1;
    box.innerHTML = `<h3>Проверь желание перед публикацией</h3><p class="small muted">Пока это предпросмотр. Желание появится на сайте после подтверждения.</p>${typeof publicationChecklistV53 === 'function' ? publicationChecklistV53(form, state) : ''}<article class="card"><h3>${esc(record.title)}</h3><p><i class="ic-pin-v65" aria-hidden="true"></i>${esc(record.city)} · ${esc(record.category)}</p><strong>${money(record.budget)}</strong>${timingMarkupV41(record)}<p class="small muted">Актуальность публикации: ${days} дн.</p><div class="preview-photos-v42">${images.map(src => `<img src="${esc(src)}" alt="Фото-пример желания">`).join('')}</div><p class="small muted">Фотографий: ${state.files.length + state.keep.length}</p>${f.get('sharing_enabled_v49') === 'on' ? '<p class="small">Разрешена передача публичного желания магазинам и партнёрам Network.</p>' : ''}${f.get('district_v49') ? `<p class="small">Район для аналитики: ${esc(f.get('district_v49'))}</p>` : ''}${requestDetailsMarkupV51(record)}</article><div class="preview-actions-v42"><button class="btn ghost" type="button" data-on-click="backWishPreviewV42()">Вернуться к редактированию</button><button class="btn" type="button" id="wishPublishConfirmV42" data-on-click="confirmWishV42(this)">Подтвердить и опубликовать</button></div>`;
    wishPreviewV42 = {
      form,
      state,
      stamp: accountStampV29(),
      fingerprint: previewFingerprintV42(form, state),
      children,
      box
    };
    children.forEach(([el]) => (el.hidden = true));
    form.classList.add('wish-preview-active-v42');
    form.append(box);
    box.focus();
    box.scrollIntoView({ block: 'start' });
    /* Аудит 164.3.109, п. 5: название и выбранная модель явно о разном — подсказка на предпросмотре */
    const shown = wishPreviewV42;
    if (form.elements.detail_brand?.value) gimmiCore.lazy('wish-match-v164.js', () => window.gimmiWishMatch).then(m => m.show(shown)).catch(e => gimmiCore.report('wish-match', 'publication-v42', e));
  } catch (e) {
    failSubmitV52(form, e.message || 'Проверь желание');
  }
};
function fixPreviewFieldV53(name) {
  backWishPreviewV42();
  focusWishFieldV53($('modal')?.querySelector('form'), name);
}
function backWishPreviewV42() {
  const p = wishPreviewV42;
  wishPreviewV42 = null;
  if (!p) return;
  p.box.remove();
  p.form.classList.remove('wish-preview-active-v42');
  for (const [el, hidden] of p.children) if (el.isConnected) el.hidden = hidden;
  if (p.form.isConnected) p.form.elements.title?.focus();
}
async function confirmWishV42(button) {
  const p = wishPreviewV42;
  if (!p || button.disabled) return;
  if (!accountCurrentV29(p.stamp) || requestEditorState !== p.state || !p.form.isConnected) {
    backWishPreviewV42();
    return;
  }
  if (previewFingerprintV42(p.form, p.state) !== p.fingerprint) {
    backWishPreviewV42();
    return toast('Данные изменились. Проверь предпросмотр заново.');
  }
  button.disabled = true;
  p.state.sentV164 = p.fingerprint;
  backWishPreviewV42();
  return submitRequestBaseV42({ preventDefault() {}, target: p.form });
}
const clearEditorBaseV42 = clearRequestEditor;
clearRequestEditor = function () {
  const result = clearEditorBaseV42();
  if (!requestEditorState) wishPreviewV42 = null;
  return result;
};
const auctionPanelBaseV42 = auctionPanelContent;
auctionPanelContent = function (r, s) {
  const markup = auctionPanelBaseV42(r, s);
  return (
    markup +
    (s.status === 'active' && auctionRemaining(s) > 0 && r?.buyer_id !== user?.id
      ? '<p class="small muted">Покупатель может завершить торги досрочно.</p>'
      : '') +
    (r?.buyer_id === user?.id && r.status === 'open' && !r.is_hidden && s.status === 'active' && auctionRemaining(s) > 0
      ? `<button type="button" class="btn warn block" data-auction-finish-v42="${r.id}" data-on-click="finishAuctionV42('${r.id}',this)">Завершить торги сейчас</button><p class="small muted">${s.best_price == null ? 'Ставок пока нет: после завершения предложений к желанию больше не будет.' : 'Новые ставки прекратятся. Предложения сохранятся, продавца выбираешь ты.'}</p>`
      : '')
  );
};
async function finishAuctionV42(id, button) {
  if (!requireAuth() || button.disabled) return;
  /* Аудит 116, п. 658: ставок нет — выбирать будет некого, а предложений больше не придёт. Говорим до нажатия. */
  const empty = cachedAuction(id)?.best_price == null;
  if (!await gimmiCore.ask(empty
    ? { title: 'Завершить торги?', text: 'Ставок пока нет. Если завершить, предложений к этому желанию больше не будет — понадобится новое.', input: false, ok: 'Завершить', cancel: 'Оставить торги', keep: true }
    : { title: 'Завершить торги сейчас?', text: 'Новые ставки прекратятся, полученные предложения сохранятся. Возобновить эти торги нельзя. После завершения можно выбрать продавца.', input: false, ok: 'Завершить' })) return;
  if (!startAction('finish-auction:' + id)) return;
  const stamp = accountStampV29(),
    actor = user.id;
  button.disabled = true;
  try {
    const { data, error } = await db.rpc('hochu_auction_finish_v42', { p_request_id: id });
    if (error) throw error;
    if (!accountCurrentV29(stamp)) return;
    auctionStore(data, actor);
    updateAuctionControls(id);
    await loadAuctionPanel(id);
    if (typeof loadAuctionFeed === 'function') await loadAuctionFeed(true);
    toast('Торги завершены. ' + (data?.best_price == null ? 'Ставок не было.' : 'Можно выбрать продавца.'));
  } catch (e) {
    if (accountCurrentV29(stamp)) toast(auctionError(e));
  } finally {
    if (button.isConnected) button.disabled = false;
    endAction('finish-auction:' + id);
  }
}
const showIntroBaseV42 = showIntroV32,
  finishIntroBaseV42 = finishIntroV32;
showIntroV32 = function () {
  showIntroBaseV42();
  document.querySelector('.how-entry-v42')?.setAttribute('aria-expanded', 'true');
};
finishIntroV32 = function () {
  finishIntroBaseV42();
  document.querySelector('.how-entry-v42')?.setAttribute('aria-expanded', 'false');
};
function toggleHowV42() {
  if ($('homeIntroV32')?.hidden) openIntroV32();
  else finishIntroV32();
}
