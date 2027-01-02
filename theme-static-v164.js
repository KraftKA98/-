// 164.3.57 (аудит, п. 002): поисковые страницы (категории, желания, «Продавцам», «Бизнесу») следуют тому же выбору
// экрана, что приложение и документы (ключ gimi-theme-v78). Без выбора действует настройка системы (seo.css, @media).
// 164.3.58 (п. 005): в шапке — та же кнопка «Тёмный экран», что в приложении и документах.
(() => {
  const KEY = 'gimi-theme-v78', root = document.documentElement;
  const stored = () => { try { return localStorage.getItem(KEY); } catch { return null; } }; // без хранилища — по системе
  const save = v => { try { localStorage.setItem(KEY, v); return true; } catch { return false; } };
  const choice = stored();
  if (choice === 'dark' || choice === 'light') root.dataset.theme = choice;
  const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4l1.4-1.4M17 7l1.4-1.4"/></svg>';
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const paint = button => {
    const dark = isDark();
    button.setAttribute('aria-pressed', String(dark));
    button.setAttribute('aria-label', dark ? 'Светлый экран' : 'Тёмный экран');
    button.title = dark ? 'Светлый экран' : 'Тёмный экран';
    button.innerHTML = dark ? SUN : MOON;
  };
  /* Аудит 119, п. 864: рекламная метка из адреса страницы («Продавцам», «Бизнесу», раздел, справочник) едет дальше в ссылках приложения и
     соседних страниц — как share=1 (open-wish-v164.js). Только эти три метки, без прочего из адреса; на устройство ничего не пишем, а
     учитывает их приложение, как и раньше, после «Принять аналитику». Ссылка со своей меткой остаётся прежней. */
  const site = new URL('.', document.currentScript.src), from = new URLSearchParams(location.search),
    marks = ['utm_source', 'utm_medium', 'utm_campaign'].filter(k => from.get(k)?.trim());
  if (marks.length) document.addEventListener('DOMContentLoaded', () => {
    for (const a of document.querySelectorAll('a[href]')) {
      const url = new URL(a.href);
      if (url.origin !== site.origin || !url.pathname.startsWith(site.pathname) || !url.pathname.endsWith('/') || url.searchParams.has('utm_source')) continue;
      for (const k of marks) url.searchParams.set(k, from.get(k).trim().slice(0, 100));
      a.href = url.href;
    }
  });
  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('[data-theme-toggle]');
    if (!button) return;
    button.hidden = false;
    paint(button);
    button.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      root.dataset.theme = next;
      save(next); // без хранилища выбор действует до перезагрузки
      paint(button);
    });
  });
})();

// Та же панель и настройка, что на главной.
if(document.currentScript?.src){
 const vision=document.createElement('script');
 vision.src=new URL('vision-v164.js',document.currentScript.src).href;
 document.addEventListener('DOMContentLoaded',()=>document.body.append(vision),{once:true});
}
