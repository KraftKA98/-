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
      `<div class="user-identity-v48"><div class="user-avatar-v48" data-user-avatar-v48><span aria-hidden="true">👤</span></div><div class="user-name-v48"><h3>${esc(p.name || 'Пользователь')}</h3><div data-user-rating-v47><p class="small muted">Загружаем оценку…</p></div></div></div>${presenceMarkupV41(id)}<p class="small muted"><i class="ic-pin-v65" aria-hidden="true"></i>${esc(p.city || 'Город не указан')}</p><p class="qa-text">${esc(p.about || 'Описание пока не заполнено')}</p><div class="person-actions-v157">${id !== user.id ? `<button class="btn" data-on-click="startDirectSellerV237('${id}')">Написать пользователю</button>` : ''}<div class="person-links-v157"><button class="btn ghost" data-on-click="openBuyerReputation('${id}')">${uiIcon('clock')}История покупателя</button>${p.social_enabled ? `<button class="btn ghost" data-on-click="openSocialProfile('${id}')">Социальный профиль и публикации</button>` : ''}${backChat ? `<button class="btn ghost" data-on-click="openDirectChatV237('${backChat}')">Вернуться в личный чат</button>` : ''}</div></div><div class="person-blocks-v157" data-person-v157="${id}"></div>`
    )
  );
  /* CL2-DES-10: заголовок окна — имя человека, а не «Страница пользователя». */ if (view && shownName) {
    const t = $('dialogTitleV138');
    if (t) t.textContent = shownName;
  }
  if (view) void loadUserRatingV47(id, view.host.querySelector('[data-user-rating-v47]'));
  return view;
}

/* Новый аудит, пп. 644 и 654: две репутации — каждая подписана, кто оценивал, и ведёт на свою страницу.
   Как о продавце — публичный профиль (есть у тех, кто хоть раз отвечал), как о покупателе — «История покупателя». */
async function loadUserRatingV47(id, host) {
  const stamp = accountStampV29(),
    panel = host?.closest('#growthPanel'),
    old = loadUserRatingV47.own;
  /* «Личный кабинет» перерисовывается часто — свою оценку держим минуту. */
  if (!host || (!panel && old?.stamp === stamp && Date.now() - old.at < 60000)) return;
  const failed = e => void gimmiCore.report('user_rating', 'user-page', e);
  const [p, b] = await Promise.all([
    gimmiCore.rpc('gimmi_public_profile_v157', { p_user_id: id }, { module: 'user-page' }).catch(failed),
    growthRpc('buyer_reputation', { buyer_id: id }).catch(failed)
  ]);
  if (!accountCurrentV29(stamp) || (!panel && !b)) return;
  const mark = (n, avg) =>
    (n && Number(avg) ? Number(avg).toFixed(1).replace('.', ',') + ' · ' : '') + n + ' ' + reviewWordV47(n);
  const sold = p?.seller_id === id && p,
    unchecked = Number(sold.unchecked_review_count) || 0,
    link = (text, seller) =>
      `<button class="profile-reviews-link-v46" ${seller && id === user.id ? 'data-action="my-seller-page"' : seller ? `data-on-click="showSeller('${id}')"` : `data-on-click="openBuyerReputation('${id}')"`} aria-label="${esc(text)} — открыть отзывы ${seller ? 'о продавце' : 'о покупателе'}">${uiIcon('star')}${esc(text)} <span aria-hidden="true">→</span></button>`;
  const rows = [];
  if (sold.review_count || unchecked)
    rows.push(
      link(
        [
          sold.review_count && mark(sold.review_count, sold.average_rating) + ' покупателей',
          unchecked && (sold.review_count ? 'ещё ' : '') + unchecked + ' на проверке'
        ]
          .filter(Boolean)
          .join(' · '),
        true
      )
    );
  if (b?.review_count) rows.push(link(mark(b.review_count, b.rating) + ' продавцов'));
  const html =
    rows.join('') ||
    (p === undefined || !b
      ? '<p class="small muted">Оценки сейчас недоступны</p>'
      : link('Пока нет отзывов', sold.completed_deals || (id === user.id && !b.completed)));
  if (!panel) loadUserRatingV47.own = { stamp, html, at: Date.now() };
  if (host.isConnected) host.innerHTML = html;
  if (!panel?.isConnected) return;
  setUserAvatarV48(host, sold.avatar_path);
  gimmiCore
    .lazy('person-v164.js', () => window.gimmiPerson)
    .then(m => m.paint(panel, id, sold, b))
    .catch(e => gimmiCore.report('person', 'user-page', e));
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
