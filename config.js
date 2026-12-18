// ХОЧУ. 6.0 — публичные параметры Supabase.
// Скопируй Project URL и publishable key (или legacy anon key) из Supabase.
// Ключ service_role / secret key сюда НИКОГДА не вставляй!
window.HOCHU_CONFIG = {
  supabaseUrl: 'https://vpgzqrwjttyasympoxjm.supabase.co',
  supabaseKey: 'sb_publishable_sav9wAW0hWMZbCJ8KCdUPA_pp7OkbpV',
  // Вход через VK ID. Пока поле пустое, кнопка не показывается.
  // vkAppId — идентификатор приложения VK ID.
  vkAppId: '',
  // Вход по SMS-коду. Включать (true) только после подключения SMS-агрегатора в Supabase Auth —
  // см. supabase/functions/gimi-sms-hook-v114/README.md. Пока false, кнопка «Получить код» неактивна.
  phoneAuth: false,
  // Серверная проверка фото (функция gimi-image-check-v116): после загрузки файл проверяется и очищается на сервере.
  // Если функция недоступна, загрузка проходит как раньше. Выключить: false. Порядок включения и отката —
  // supabase/functions/gimi-image-check-v116/README.md.
  imageCheck: true,
  // Уменьшенные обложки через Supabase Image Transformations (только платный тариф). На бесплатном — false.
  imageTransform: false
};
