async function publicUserV149(id) {
  const { data, error } = await db.rpc('gimi_account_v149', { p_action: 'profile', p_data: { user_id: id } });
  if (error) throw error;
  return data;
}
async function openUserPage(id, backChat = null) {
  if (user) enterViewV50('user:' + id, () => openUserPage(id, backChat));
  let shownName = '';
  const view = await growthView(
    '👤 Страница пользователя',
    () => publicUserV149(id),
    p => (
      (shownName = p.name || ''),
      `<div class="user-identity-v48"><div class="user-avatar-v48" data-user-avatar-v48><span aria-hidden="true">👤</span></div><div class="user-name-v48"><h3>${esc(p.name || 'Пользователь')}</h3><div data-user-rating-v47><button class="profile-reviews-link-v46" data-on-click="showSeller('${id}')" aria-label="Открыть оценки и отзывы пользователя">${uiIcon('star')}Загружаем оценку… <span aria-hidden="true">→</span></button></div></div></div>${presenceMarkupV41(id)}<p class="small muted"><i class="ic-pin-v65" aria-hidden="true"></i>${esc(p.city || 'Город не указан')}</p><p class="qa-text">${esc(p.about || 'Описание пока не заполнено')}</p><div class="person-actions-v157">${id !== user.id ? `<button class="btn" data-on-click="startDirectSellerV237('${id}')">Написать пользователю</button>` : ''}<div class="person-links-v157"><button class="btn ghost" data-on-click="openBuyerReputation('${id}')">${uiIcon('clock')}История покупателя</button>${p.social_enabled ? `<button class="btn ghost" data-on-click="openSocialProfile('${id}')">Социальный профиль и публикации</button>` : ''}${backChat ? `<button class="btn ghost" data-on-click="openDirectChatV237('${backChat}')">Вернуться в личный чат</button>` : ''}</div></div><div class="person-blocks-v157" data-person-v157="${id}"></div>`
    )
  );
  /* CL2-DES-10: заголовок окна — имя человека, а не «Страница пользователя». */ if (view && shownName) {
    const t = $('dialogTitleV138');
    if (t) t.textContent = shownName;
  }
  if (view) void loadUserRatingV47(id, view.host.querySelector('[data-user-rating-v47]'));
  return view;
}

async function loadUserRatingV47(id, host) {
  const stamp = accountStampV29();
  if (!host) return;
  try {
    const { data: p, error } = await db.rpc('gimmi_public_profile_v157', { p_user_id: id });
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    if (error || !p || p.seller_id !== id) throw error || Error('Оценка недоступна');
    setUserAvatarV48(host, p.avatar_path);
    const count = Math.max(0, Number(p.review_count) || 0),
      avg = Number(p.average_rating);
    const unchecked = Math.max(0, Number(p.unchecked_review_count) || 0);
    const text =
      (count && Number.isFinite(avg)
        ? avg.toFixed(1) + ' · ' + count + ' ' + reviewWordV47(count)
        : 'Пока нет отзывов') + (unchecked ? ' · ещё ' + unchecked + ' на проверке' : '');
    host.innerHTML = `<button class="profile-reviews-link-v46" data-on-click="showSeller('${id}')" aria-label="Открыть оценки и отзывы пользователя">${uiIcon('star')}${esc(text)} <span aria-hidden="true">→</span></button>`;
    trustLineV157(host, p);
  } catch {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<button class="profile-reviews-link-v46" data-on-click="showSeller('${id}')" aria-label="Открыть оценки и отзывы пользователя">${uiIcon('star')}Открыть оценки <span aria-hidden="true">→</span></button>`;
  }
}
function reviewWordV47(n) {
  return n % 100 >= 11 && n % 100 <= 14
    ? 'отзывов'
    : n % 10 === 1
      ? 'отзыв'
      : n % 10 >= 2 && n % 10 <= 4
        ? 'отзыва'
        : 'отзывов';
}

function setUserAvatarV48(ratingHost, path) {
  const holder = ratingHost.closest('#growthPanel')?.querySelector('[data-user-avatar-v48]');
  if (!holder || !path) return;
  try {
    const stamp = accountStampV29(),
      img = document.createElement('img');
    img.alt = 'Фотография пользователя';
    img.hidden = true;
    img.onload = () => {
      if (accountCurrentV29(stamp) && holder.isConnected) {
        img.hidden = false;
        holder.replaceChildren(img);
      }
    };
    img.onerror = () => img.remove();
    holder.append(img);
    avatarURL(path).then(
      url => (img.src = url),
      () => img.remove()
    );
  } catch {
    /* Keep the placeholder when the avatar cannot be loaded. */
  }
}

/* CL2-DES-10: строка доверия под именем — кто это, с какого времени на ГИММИ и сколько завершённых сделок. */
function trustLineV157(host, p) {
  const box = host.closest('.user-identity-v48');
  if (!box || box.parentElement.querySelector('.trust-line-v157')) return;
  const deals = Math.max(0, Number(p.completed_deals) || 0),
    raw = p.created_at || p.registered_at || p.joined_at,
    since =
      raw && !Number.isNaN(Date.parse(raw))
        ? new Date(raw)
            .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
            .replace(/^\d+\s/, '')
        : '';
  const parts = [
    { company: 'Проверенная компания', ip: 'Проверенный ИП', self: 'Проверенный самозанятый' }[p.seller_status] ||
      (p.seller_type === 'business' ? 'Компания' : 'Частное лицо'),
    since ? 'на ГИММИ с ' + since : '',
    deals ? gimmiCore.plural(deals, 'сделка', 'сделки', 'сделок') : 'пока без сделок'
  ].filter(Boolean);
  const line = document.createElement('p');
  line.className = 'trust-line-v157';
  line.textContent = parts.join(' · ');
  box.after(line);
  void personBlocksV157(host, p, line);
}

/* CL2-DES-10: блоки страницы человека — время ответа в строке доверия, категории, активность и последние отзывы.
   Данные — агрегаты gimmi_person_v157 и отзывы из gimmi_public_profile_v157; цены и названия чужих желаний не показываются. */
function responseTextV157(min) {
  /* ГИММИ 158 (AUDIT-030): нет данных — нет обещания «отвечает в течение часа». */ if (min == null || min === '')
    return '';
  const m = Number(min);
  if (!Number.isFinite(m)) return '';
  if (m <= 60) return 'отвечает в течение часа';
  if (m <= 180) return 'отвечает за 2–3 часа';
  if (m <= 1440) return 'отвечает в течение дня';
  return 'отвечает за ' + gimmiCore.plural(Math.round(m / 1440), 'день', 'дня', 'дней');
}
async function personBlocksV157(host, p, line) {
  const panel = host.closest('#growthPanel') || document,
    slot = panel.querySelector('[data-person-v157]');
  if (!slot || slot.dataset.ready) return;
  slot.dataset.ready = '1';
  const stamp = accountStampV29();
  let d = null;
  try {
    d = await gimmiCore.rpc('gimmi_person_v157', { p_user_id: slot.dataset.personV157 }, { module: 'user-page' });
  } catch (e) {
    gimmiCore.report('person', 'user-page', e);
  }
  if (!accountCurrentV29(stamp) || !slot.isConnected) return;
  const H = gimmiCore.html,
    resp = responseTextV157(d?.response_min),
    since =
      d?.since && !/на ГИММИ с/.test(line.textContent)
        ? 'на ГИММИ с ' +
          new Date(d.since)
            .toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
            .replace(/^\d+\s/, '')
        : '';
  if (line.isConnected) {
    const t = line.textContent.split(' · ');
    if (since) t.splice(1, 0, since);
    if (resp) t.push(resp);
    line.textContent = t.join(' · ');
  }
  const cats = Array.isArray(d?.categories) ? d.categories : [],
    reviews = Array.isArray(p.recent_reviews)
      ? p.recent_reviews.filter(r => r.counted !== false && String(r.comment || '').trim()).slice(0, 3)
      : [],
    act = [
      Number(d?.active_offers)
        ? gimmiCore.plural(
            Number(d.active_offers),
            'активное предложение',
            'активных предложения',
            'активных предложений'
          )
        : '',
      Number(d?.open_wishes)
        ? gimmiCore.plural(Number(d.open_wishes), 'открытое желание', 'открытых желания', 'открытых желаний')
        : ''
    ].filter(Boolean);
  slot.innerHTML = String(
    H`${cats.length ? H`<section><h4>Категории</h4><p class="person-cats-v157">${cats.map(c => H`<span class="chip">${c}</span>`)}</p></section>` : ''}${act.length ? H`<section><h4>Сейчас</h4><p>${act.join(' · ')}</p></section>` : ''}<section><h4>Отзывы</h4>${reviews.length ? reviews.map(r => H`<blockquote class="person-review-v157"><b>${'★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 0)))}</b> ${String(r.comment).slice(0, 240)}</blockquote>`) : H`<p class="small muted">Пока нет отзывов</p>`}</section>`
  );
}
