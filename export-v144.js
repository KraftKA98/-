/* Гимми 144: кнопка «Скачать мои данные» — один файл JSON со всеми данными аккаунта. */
(() => {
  'use strict';
  let busy = false;
  async function download(button) {
    if (busy || !requireAuth()) return;
    busy = true; button.disabled = true;
    const label = button.textContent, actor = user.id;
    button.textContent = 'Собираем данные…';
    try {
      const session = await db.auth.getSession();
      const token = session.data?.session?.access_token;
      if (!token) throw Error('Войдите в аккаунт заново');
      const r = await fetch(window.HOCHU_CONFIG.supabaseUrl + '/functions/v1/gimi-data-export-v144', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: window.HOCHU_CONFIG.supabaseKey, authorization: 'Bearer ' + token }, body: '{}' });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data) throw Error(data?.error || 'Не удалось собрать данные. Попробуйте позже.');
      if (user?.id !== actor) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url; link.download = 'gimmi-moi-dannye-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      toast('Файл с вашими данными сохранён. Ссылки на фото в нём действуют 24 часа.');
    } catch (error) { if (user?.id === actor) toast(error.message || 'Не удалось собрать данные. Попробуйте позже.'); }
    finally { busy = false; if (button.isConnected) { button.disabled = false; button.textContent = label; } }
  }
  document.addEventListener('click', event => { const button = event.target.closest?.('[data-export-v144]'); if (button) void download(button); });
})();
