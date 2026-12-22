// 164.3.57 (аудит, п. 002): поисковые страницы (категории, желания, «Продавцам», «Бизнесу») следуют тому же выбору
// экрана, что приложение и документы (ключ gimi-theme-v78). Без выбора действует настройка системы (seo.css, @media).
(() => {
  const stored = () => { try { return localStorage.getItem('gimi-theme-v78'); } catch { return null; } }; // без хранилища — по системе
  const choice = stored();
  if (choice === 'dark' || choice === 'light') document.documentElement.dataset.theme = choice;
})();
