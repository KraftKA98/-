// Сбор участников совместной покупки и состояние отправки форм. Черновики — в drafts-v164.js.
function crowdProgressV52(c) {
  const members = Math.max(0, Number(c.members) || 0),
    target = Math.max(1, Number(c.target_size) || 1);
  return `<section class="crowd-progress-v52" aria-label="Сбор участников"><div><strong>👥 ${members} из ${target} участников</strong><span class="small muted">до ${esc(new Date(c.ends_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</span></div><progress value="${Math.min(members, target)}" max="${target}" aria-label="Участники группы: ${members} из ${target}"></progress></section>`;
}
function beginSubmitV52(form, label) {
  const button = form.querySelector('button[type="submit"],button:not([type])');
  const feedback = { form, button, label: button?.textContent, html: button?.innerHTML, disabled: button?.disabled, icon: !!button && ((!!button.querySelector('svg') && !button.textContent.trim()) || (button.getAttribute('aria-label') === 'Отправить сообщение' && /^[➤→]$/.test(button.textContent.trim()))) };
  form.setAttribute('aria-busy', 'true');
  const old = form.querySelector('[data-submit-feedback-v52]');
  if (old) old.remove();
  if (button) {
    if (!feedback.icon) button.textContent = label;
    button.disabled = true;
  }
  return feedback;
}
function failSubmitV52(form, message) {
  if (!form?.isConnected) return;
  let el = form.querySelector('[data-submit-feedback-v52]');
  if (!el) {
    el = document.createElement('p');
    el.dataset.submitFeedbackV52 = '';
    el.className = 'notice submit-error-v52';
    el.setAttribute('role', 'alert');
  }
  /* аудит 119, п. 805: причина — рядом с кнопкой и на экране, пока человек не исправит форму или не повторит */
  const row = form.querySelector('.wizard-actions-v59 [type=submit]')?.parentElement;
  row ? row.before(el) : form.append(el);
  /* п. 756: ошибка — словами сайта; повторить советуем, только если повтор поможет (не дошло из-за связи) */
  const text = gimmiCore.humanError(message || 'Не удалось отправить').replace(/\.$/, ''),
    kind = /Нет (?:связи|соединения)|слишком долго|не ответил/i.test(text)
      ? 'lost'
      : /^(?:Желание (?:уже закрыто|недоступно)|Срок актуальности желания)/.test(text)
        ? 'gone'
        : /^Торги завершены|доступно только в торгах/.test(text)
          ? 'over'
          : 'fix';
  el.dataset.submitFeedbackV52 = kind;
  el.textContent =
    { gone: /^Срок/.test(text) ? 'Срок желания вышел' : 'Желание уже закрыто', over: 'Торги завершены, новые цены не принимаются' }[kind] || text;
  el.append('. Введённые данные сохранены в форме.' + (kind === 'lost' ? ' Повтори отправку.' : ''));
  const wish = kind === 'gone' && form.dataset.unitRequestV122;
  if (wish) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'mini-link';
    more.textContent = 'Похожие желания';
    more.addEventListener('click', () => openDiscovery(wish));
    el.append(' ', more);
  }
  el.scrollIntoView({ block: row ? 'center' : 'nearest' });
}
function endSubmitV52(feedback, retry) {
  if (!feedback) return;
  const { form, button, label, html, disabled, icon } = feedback;
  form.removeAttribute('aria-busy');
  if (button?.isConnected) {
    button.disabled = disabled;
    if (retry && !icon) button.textContent = form.querySelector('[data-submit-feedback-v52=lost]') ? 'Повторить отправку' : label;
    else if (html != null) button.innerHTML = html;
  }
}
function revealCrowdDealV52(host, data) {
  const signature = JSON.stringify([data.deal_id, data.status, data.my_decision, data.confirmation_deadline]);
  if (host.dataset.dealSeenV52 !== signature) {
    host.dataset.dealSeenV52 = signature;
    const terms = host.closest('.crowd-terms-v52');
    if (terms) terms.open = true;
  }
}
