// ГИММИ 164.3.11 (аудит, п. 289, шаг 1): публичный ответ продавца на отзыв и счёт сделок рядом с рейтингом.
// Подгружается только при открытии «Профиль и отзывы» (gimmiCore.lazy), в стартовый объём не входит.
(() => {
  const H = gimmiCore.html;
  gimmiCore.style(
    'review-reply-v164',
    `@layer components{
    .review-reply-v164{margin:10px 0 0;padding:10px 12px;border-left:3px solid var(--g-sage,#86a58c);border-radius:0 var(--g-radius-md,14px) var(--g-radius-md,14px) 0;background:var(--g-soft,#edf3ea)}
    .review-reply-v164 b{display:block;font-size:13px;font-weight:600}
    .review-reply-v164 p{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
    .review-reply-form-v164{display:grid;gap:8px;margin:10px 0 0}
    .review-reply-form-v164 textarea{width:100%;min-height:88px}
    .review-deals-v164{margin:10px 0 0}
  }`
  );
  const day = t => {
    const d = Date.parse(t || '');
    return Number.isNaN(d) ? '' : new Date(d).toLocaleDateString('ru-RU');
  };
  const replyBlock = a =>
    H`<div class="review-reply-v164"><b>Ответ продавца${day(a.created_at) ? ' · ' + day(a.created_at) : ''}</b><p>${String(a.body || '')}</p></div>`;
  const askButton = id =>
    H`<button type="button" class="mini-link" data-action="review-reply-v164" data-id="${id}">Ответить на отзыв</button>`;

  window.gimmiReviewReplyV164 = async function ({ id }) {
    const root = document.querySelector('#modal .public-seller-v234')?.closest('#modal');
    if (!root || typeof user === 'undefined' || !user) return;
    const { data, error } = await db.rpc('gimmi_review_extras', { p_seller: id });
    if (error) throw error;
    if (!data || !root.isConnected || root.querySelector('[data-review-extras-v164]')) return;
    const done = Number(data.completed) || 0,
      off = Number(data.cancelled) || 0,
      broken = Number(data.broken) || 0; // 164.3.79 (п. 289)
    if (done + off > 0) {
      const line = document.createElement('p');
      line.className = 'small muted review-deals-v164';
      line.dataset.reviewExtrasV164 = '';
      line.textContent =
        'Сделок завершено: ' +
        done +
        (off ? ' · не состоялось: ' + off : '') +
        (broken ? ' (по вине продавца: ' + broken + ')' : '');
      root.querySelector('.trust-kpis')?.after(line);
    }
    const byReview = new Map((Array.isArray(data.replies) ? data.replies : []).map(a => [a.review_id, a]));
    for (const box of root.querySelectorAll('.trust-review[data-review-v164]')) {
      const rid = box.dataset.reviewV164;
      if (!rid || box.querySelector('.review-reply-v164,[data-action="review-reply-v164"]')) continue;
      const a = byReview.get(rid);
      if (a) box.insertAdjacentHTML('beforeend', String(replyBlock(a)));
      else if (user.id === id) box.insertAdjacentHTML('beforeend', ' ' + String(askButton(rid)));
    }
  };

  window.gimmiReviewReplyV164.block = replyBlock; // п. 827: окно «Твой отзыв» (notice-go-v164.js)

  gimmiCore.actions.on('review-reply-v164', el => {
    const box = el.closest('.trust-review');
    if (!box || box.querySelector('.review-reply-form-v164')) return;
    el.hidden = true;
    box.insertAdjacentHTML(
      'beforeend',
      String(
        H`<form class="review-reply-form-v164" data-id="${el.dataset.id}"><label class="small" for="reviewReplyV164">Твой ответ увидят все, кто откроет профиль. Ответить можно один раз, без ссылок и телефонов.</label><textarea id="reviewReplyV164" maxlength="600" required placeholder="Например: что произошло и как решили вопрос"></textarea><div class="row"><button type="button" class="btn" data-action="review-reply-send-v164">Опубликовать ответ</button><button type="button" class="btn ghost" data-action="review-reply-cancel-v164">Отмена</button></div></form>`
      )
    );
    box.querySelector('textarea')?.focus();
  });
  gimmiCore.actions.on('review-reply-cancel-v164', el => {
    const form = el.closest('.review-reply-form-v164'),
      box = form?.closest('.trust-review');
    form?.remove();
    const ask = box?.querySelector('[data-action="review-reply-v164"]');
    if (ask) ask.hidden = false;
  });
  gimmiCore.actions.on('review-reply-send-v164', async el => {
    const form = el.closest('.review-reply-form-v164'),
      box = form?.closest('.trust-review');
    if (!form || !box) return;
    const text = form.querySelector('textarea').value.trim();
    if (text.length < 2) return toast('Напиши ответ — хотя бы пару слов');
    el.disabled = true;
    try {
      const { data, error } = await db.rpc('gimmi_review_reply', { p_review: form.dataset.id, p_body: text });
      if (error) throw error;
      form.remove();
      box.querySelector('[data-action="review-reply-v164"]')?.remove();
      box.insertAdjacentHTML('beforeend', String(replyBlock(data || { body: text })));
      toast('Ответ опубликован');
    } catch (e) {
      el.disabled = false;
      toast(gimmiCore.humanError ? gimmiCore.humanError(e) : e?.message || 'Не удалось опубликовать ответ');
    }
  });
})();
