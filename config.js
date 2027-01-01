// ХОЧУ. 6.0 — публичные параметры Supabase.
// Скопируй Project URL и publishable key (или legacy anon key) из Supabase.
// Ключ service_role / secret key сюда НИКОГДА не вставляй!
window.HOCHU_CONFIG = {
  supabaseUrl: 'https://vpgzqrwjttyasympoxjm.supabase.co',
  supabaseKey: 'sb_publishable_sav9wAW0hWMZbCJ8KCdUPA_pp7OkbpV',
  // Вход через VK ID. Пока поле пустое, кнопка не показывается.
  // vkAppId — идентификатор приложения VK ID.
  vkAppId: '',
  // Вход через Яндекс ID (164.3.88): идентификатор приложения. Пусто — кнопки нет.
  yandexAppId: '',
  // Вход по SMS-коду. Включать (true) только после подключения SMS-агрегатора в Supabase Auth —
  // см. supabase/functions/gimi-sms-hook-v114/README.md. Пока false, кнопка «Получить код» неактивна.
  phoneAuth: false,
  // Уменьшенные обложки через Supabase Image Transformations (только платный тариф). На бесплатном — false.
  imageTransform: false,
  // Откуда скачивается модель распознавания речи (около 70 МБ). Пусто — с Hugging Face. Со своим хостингом — адрес папки,
  // например 'https://гими.рф/models/' : файлы кладёт node scripts/speech-model-v164.mjs <папка>. После сборки (node build.mjs)
  // адреса Hugging Face сами уходят из политики содержимого (аудит, п. 197).
  speechModelBase: '',
  // MIG-003: после переезда на новый адрес — true: вошедшему один раз предложим включить уведомления заново
  // (подписка браузера привязана к прежнему адресу и не переносится). До переезда — false.
  moved: false
};

// Один критерий подключения для основного клиента и опережающих запросов.
window.gimmiBackendOrigin = function (cfg = window.HOCHU_CONFIG || {}) {
  try {
    const u = new URL(cfg.supabaseUrl);
    const key = cfg.supabaseKey;
    if (u.protocol !== 'https:' || !u.hostname || u.username || u.password ||
        u.pathname !== '/' || u.search || u.hash || typeof key !== 'string' ||
        !key.trim() || key.trim() !== key || key.startsWith('PASTE')) return '';
    return u.origin;
  } catch { return ''; }
};
window.gimmiBackendStorageKey = function (cfg = window.HOCHU_CONFIG || {}) {
  const origin = window.gimmiBackendOrigin(cfg);
  return origin ? 'sb-' + new URL(origin).hostname.split('.')[0] + '-auth-token' : '';
};
