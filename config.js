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
  speechModelBase: ''
};
