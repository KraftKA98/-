let guidanceStampV32 = null,
  guidanceBusyV32 = false,
  guidanceTimerV32 = null,
  introStepV32 = 0;
const wishActivityV32 = new Map();
function guidanceRpcV32(action, data = {}) {
  return action === 'activity' && data.ids ? sharedActivityV149(data) : guidanceReadV32(action, data);
}
async function guidanceReadV32(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_guidance_v32', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
function syncGuidanceIdentityV32() {
  const stamp = accountStampV29();
  if (stamp === guidanceStampV32) return;
  guidanceStampV32 = stamp;
  wishActivityV32.clear();
  guidanceBusyV32 = false;
  clearTimeout(guidanceTimerV32);
}
/* Строка о предложениях: на карточку её ставит модуль карточки, в окне желания — renderWishActivityV32.
   null — ещё не загрузилось; пустая строка — показывать нечего (торги без ставок: об этом говорит панель торгов). */
const wishActivityLateV32 = new Set();
function wishActivityHtmlV32(id) {
  const s = wishActivityV32.get(id);
  if (!s) return wishActivityLateV32.has(id) ? 'Сведения о предложениях пока недоступны' : null;
  if (s.unavailable) return 'Сведения о предложениях недоступны';
  const count = Math.max(0, Number(s.offer_count) || 0),
    auction = typeof auctionFeedSummaries !== 'undefined' && auctionFeedSummaries.has(id);
  return `${count ? `<b>${uiIcon('chat')}${countWordV37(count, 'предложение', 'предложения', 'предложений')}</b>` : auction ? '' : '<span class="small muted">Пока нет предложений</span>'}${s.last_at ? `<span class="small muted">${s.own ? 'Последний ответ продавца' : 'Последнее предложение'}: ${esc(new Date(s.last_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</span>` : ''}`;
}
gimmiCard.from('activity', wishActivityHtmlV32);
function wishActivityMarkupV32(r) {
  return `<div class="wish-activity-v32" data-wish-activity="${r.id}" aria-live="polite">${wishActivityHtmlV32(r.id) ?? 'Загружаем сведения о предложениях…'}</div>`;
}
function scheduleWishActivityV32() {
  clearTimeout(guidanceTimerV32);
  guidanceTimerV32 = setTimeout(loadWishActivityV32, 150);
}
async function loadWishActivityV32() {
  syncGuidanceIdentityV32();
  if (!db || guidanceBusyV32) return;
  const stamp = accountStampV29(),
    holders = () => [...document.querySelectorAll('.page.active [data-wish-activity],#modal [data-wish-activity]')];
  const ids = [...new Set(holders().map(el => el.dataset.wishActivity))].filter(
    id => !wishActivityV32.has(id) || Date.now() - wishActivityV32.get(id).fetched > 60000
  );
  renderWishActivityV32();
  if (!ids.length) return;
  guidanceBusyV32 = true;
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100),
        rows = await guidanceRpcV32('activity', { ids: batch });
      if (!accountCurrentV29(stamp)) return;
      const found = new Map((rows || []).map(r => [r.request_id, r]));
      for (const id of batch)
        wishActivityV32.set(id, { ...(found.get(id) || { unavailable: true }), fetched: Date.now() });
      renderWishActivityV32();
    }
  } catch {
    if (accountCurrentV29(stamp)) {
      for (const id of ids) wishActivityLateV32.add(id);
      renderWishActivityV32();
    }
  } finally {
    if (accountCurrentV29(stamp)) guidanceBusyV32 = false;
  }
}
function renderWishActivityV32() {
  for (const el of document.querySelectorAll('#modal [data-wish-activity]')) {
    const html = el.closest('.wish-card') ? null : wishActivityHtmlV32(el.dataset.wishActivity);
    if (html !== null) el.innerHTML = html;
  }
  gimmiCard.paint();
}
function wishTipsV32(values) {
  const tips = [];
  if (String(values.title || '').trim().length < 10)
    tips.push({ field: 'title', text: 'Уточни название: что именно нужно и для какой задачи.' });
  if (!String(values.city || '').trim()) tips.push({ field: 'city', text: 'Укажи город, где нужен товар или услуга.' });
  const definitions = requestFieldDefinitions(values.category || '');
  if (definitions.some(([key]) => key === 'model') && !values.model)
    tips.push({
      field: 'detail_model',
      text: 'Если важна конкретная модель, укажи её. Можно оставить свободный выбор.'
    });
  if (!values.deadline)
    tips.push({ field: 'detail_deadline', text: 'Добавь желаемый срок, если покупка привязана к дате.' });
  if (!values.photos)
    tips.push({ field: 'photo', text: 'Фото-пример поможет объяснить пожелание. Добавлять его необязательно.' });
  if (!String(values.description || '').trim())
    tips.push({
      field: 'description',
      text: 'Коротко опиши важные условия: состояние, доставку или требования к работе.'
    });
  return tips;
}
function bindWishGuidanceV32(form) {
  if (!form) return;
  const host = document.createElement('aside');
  host.className = 'wish-guidance-v32';
  host.dataset.wishGuidance = '';
  form.insertBefore(host, form.querySelector('[type=submit]'));
  form.addEventListener('input', () => updateWishGuidanceV32(form));
  form.addEventListener('change', () => updateWishGuidanceV32(form));
  updateWishGuidanceV32(form);
}
function updateWishGuidanceV32(form = $('modal')?.querySelector('form')) {
  const host = form?.querySelector('[data-wish-guidance]');
  if (!host) return;
  const f = new FormData(form),
    tips = wishTipsV32({
      title: f.get('title'),
      category: f.get('category'),
      city: f.get('city'),
      description: f.get('description'),
      model: f.get('detail_model'),
      deadline: f.get('detail_deadline'),
      photos: (requestEditorState?.keep?.length || 0) + (requestEditorState?.files?.length || 0)
    });
  host.innerHTML = `<details${host.querySelector('details')?.open ? ' open' : ''}><summary>${uiIcon('spark')}Чтобы предложения были точнее</summary><p class="small muted">Это подсказки, а не обязательные условия. Желаемый срок не становится согласованной датой сделки.</p>${tips.length ? `<ul>${tips.map(t => `<li><button type="button" class="mini-link" data-focus-wish="${t.field}">${esc(t.text)}</button></li>`).join('')}</ul>` : '<p class="small">Основные подробности заполнены. Проверь условия и публикуй желание.</p>'}</details>`;
  for (const b of host.querySelectorAll('[data-focus-wish]'))
    b.onclick = () => {
      const key = b.dataset.focusWish;
      if (typeof focusWishFieldV53 === 'function') {
        focusWishFieldV53(form, key);
        return;
      }
      if (key === 'photo') {
        form.querySelector('[data-request-photos]')?.click();
        return;
      }
      form.elements[key]?.focus();
    };
}
function openWishTipsV32(id) {
  const r = requests.find(x => x.id === id);
  if (!r || r.buyer_id !== user?.id) return;
  const values = requestEditPrefill(r),
    tips = wishTipsV32({
      ...values,
      model: values.details?.model,
      deadline: values.details?.deadline,
      photos: requestPhotoPaths(r).length
    });
  modal({
    title: '✨ Как получить больше подходящих вариантов',
    body: `<p>Если предложений пока нет, проверь подробности желания. Это не гарантия отклика и не требование увеличить бюджет.</p><ul>${tips.map(t => `<li>${esc(t.text)}</li>`).join('') || '<li>Основные подробности уже есть. Можно уточнить важные условия.</li>'}<li>Если подходит доставка из другого города или похожая модель, укажи это в описании.</li><li>Если есть лишние ограничения, реши, какие из них можно ослабить. Цена и город сами не изменятся.</li></ul>${editableWish(r) ? `<button class="btn block" data-on-click="openRequestEditor('${id}')">Уточнить желание</button>` : ''}<button class="btn ghost block" data-on-click="closeModal()">Оставить как есть</button>`
  });
}
function introSeenV32() {
  try {
    return localStorage.getItem('hochu_intro_v32_done') === '1';
  } catch {
    return false;
  }
}
function showIntroV32() {
  const host = $('homeIntroV32');
  if (!host) return;
  const steps = [
    [
      '1. Создай желание',
      'Напиши, что ищешь, укажи город и бюджет. Фото и точная модель помогут продавцам понять задачу.'
    ],
    [
      '2. Сравни варианты',
      'Продавцы смогут предложить товары или услуги. Сравни цену, доставку и условия, задай вопросы в чате.'
    ],
    [
      '3. Договорись и подтверди получение',
      'Выбери продавца, согласуй дату и подтверди получение только после передачи товара или выполнения работы.'
    ]
  ];
  host.hidden = false;
  host.innerHTML = `<div class="row between"><b>${steps[introStepV32][0]}</b><span class="small muted">${introStepV32 + 1}/3</span></div><p>${steps[introStepV32][1]}</p><div class="row"><button class="btn ghost" data-on-click="finishIntroV32()">${introStepV32 === 2 ? 'Понятно' : 'Пропустить'}</button><button class="btn" data-action="${introStepV32 === 2 ? 'intro-done' : 'intro-next'}">${introStepV32 === 2 ? 'Создать желание' : 'Далее'}</button></div>`;
}
function finishIntroV32() {
  try {
    localStorage.setItem('hochu_intro_v32_done', '1');
  } catch {
    /* ignore: хранилище браузера недоступно (приватный режим) — работаем без сохранения */
  }
  if ($('homeIntroV32')) $('homeIntroV32').hidden = true;
}
function openIntroV32() {
  introStepV32 = 0;
  navigate('home');
  showIntroV32();
  $('homeIntroV32')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function initIntroV32() {
  if (!introSeenV32()) showIntroV32();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initIntroV32, { once: true });
else initIntroV32();
/* 164.3.84 (п. 135): действия вместо встроенных обработчиков. */
gimmiCore.actions.on('intro-next', () => { introStepV32++; showIntroV32(); });
gimmiCore.actions.on('intro-done', () => { finishIntroV32(); openRequest(); });
