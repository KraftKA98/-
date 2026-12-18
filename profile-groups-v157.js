/* CL2-UX-08: профиль читается тремя блоками — «Обо мне», «Настройки», «Помощь и сообщество». Блоки профиля не
   переставляются и не сворачиваются (порядок и плитки, выверенные в 154.3, остаются): перед первым элементом
   каждого блока ставится заголовок. */
(() => {
  const host = document.getElementById('profileContent');
  if (!host) return;
  const HEADS = [
    ['about', 'Обо мне', () => host.querySelector(':scope > .profile-hero')],
    ['settings', 'Настройки', () => [...host.querySelectorAll(':scope > details.panel153')].find((d) => /Диагностика|согласи/i.test(d.querySelector('summary')?.textContent || '')) || host.querySelector(':scope > .profile-shortcuts')],
    ['help', 'Помощь и сообщество', () => host.querySelector(':scope > .population-v57') || host.querySelector(':scope > .profile-help-v154')]
  ];
  function mark() {
    for (const [key, title, find] of HEADS) {
      const first = find();
      let head = host.querySelector(`:scope > .pgroup-title-v157[data-group="${key}"]`);
      if (!first) { head?.remove(); continue; }
      if (head && head.nextElementSibling === first) continue;
      if (!head) { head = document.createElement('h3'); head.className = 'pgroup-title-v157'; head.dataset.group = key; head.textContent = title; }
      first.before(head);
    }
  }
  new MutationObserver(mark).observe(host, { childList: true });
  mark();
})();
