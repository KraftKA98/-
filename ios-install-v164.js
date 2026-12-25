/* Новый аудит, п. 439: как добавить ГИММИ на экран «Домой» на iPhone — три шага со значками, как в телефоне.
   Один текст на все места: полоса «ГИММИ на главном экране» (pwa.js), строка в настройках уведомлений и просьба об
   уведомлениях (push-ui-v164.js). Подгружается, только когда подсказку открыли: gimmiCore.lazy + точка 'ios:guide'.
   В Safari 26 и новее кнопка «Поделиться» в обычном виде спрятана за «•••» рядом с адресом — начинаем с неё и
   подсказываем: «Видишь „Поделиться“ сразу — начни с него». В прежних Safari и в других браузерах — сразу с «Поделиться».
   Цвета берутся у места, куда подсказка вставлена (currentColor): она стоит и на светлой полосе, и на зелёной. */
(() => {
  const H = gimmiCore.html;
  gimmiCore.style(
    'ios-guide-v164',
    `.ios-guide-v164{flex-basis:100%;display:grid;gap:10px;margin:8px 0 0;font-size:14px;font-weight:400;line-height:1.4;text-align:left}
    .ios-guide-v164 p{margin:0;color:inherit}
    .ios-guide-v164 ol{list-style:none;margin:0;padding:0;display:grid;gap:8px;counter-reset:ios-step}
    .ios-guide-v164 li{display:grid;grid-template-columns:24px 44px minmax(0,1fr);align-items:center;gap:10px;counter-increment:ios-step}
    .ios-guide-v164 li::before{content:counter(ios-step);inline-size:24px;block-size:24px;display:grid;place-items:center;border-radius:50%;border:1px solid;font-size:13px;font-weight:600}
    .ios-guide-v164 i{inline-size:44px;block-size:44px;display:grid;place-items:center;border-radius:var(--g-radius-md,14px);border:1px solid color-mix(in srgb,currentColor 28%,transparent)}
    .ios-guide-v164 b{font-weight:600}
    .ios-guide-v164 small{display:block;font-size:13px}`,
    'components'
  );
  const icon = d =>
    H.raw(
      `<i aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg></i>`
    );
  /* Значки — как в Safari: «•••», «Поделиться» (квадрат со стрелкой вверх), «На экран „Домой“» (квадрат с плюсом). */
  const DOTS = icon('<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>');
  const SHARE = icon('<path d="M12 14.5V3.2M8.2 6.8 12 3l3.8 3.8M8 10H6.5a2 2 0 0 0-2 2v6.8a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V12a2 2 0 0 0-2-2H16"/>');
  const PLUS = icon('<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M12 8v8M8 12h8"/>');
  const DONE = icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>');
  /* Safari 26 и новее: в строке браузера версия iOS заморожена, а «Version/26» — настоящая. Нет «Version/» — другой браузер. */
  const modern = (ua = navigator.userAgent) => Number((/Version\/(\d+)/.exec(ua) || [])[1]) >= 26;
  const steps = fresh =>
    fresh
      ? [
          [DOTS, H`Нажми <b>«•••»</b> рядом с адресом сайта.<small>Видишь «Поделиться» сразу — начни с него.</small>`],
          [SHARE, H`Выбери <b>«Поделиться»</b>.`],
          [PLUS, H`Нажми <b>«На экран „Домой“»</b>, потом «Добавить».`]
        ]
      : [
          [SHARE, H`Нажми <b>«Поделиться»</b> в Safari.`],
          [PLUS, H`Прокрути список и выбери <b>«На экран „Домой“»</b>.`],
          [DONE, H`Нажми <b>«Добавить»</b>.`]
        ];
  const view = fresh =>
    H`<div class="ios-guide-v164" data-ios-guide="${fresh ? 'new' : 'old'}"><p>Добавь ГИММИ на экран «Домой» — и об ответе продавца узнаешь сразу: уведомление придёт, даже когда ГИММИ закрыт.</p><ol>${steps(
      fresh
    ).map(([pic, text]) => H`<li>${pic}<span>${text}</span></li>`)}</ol><p>Потом открой ГИММИ с иконки на экране «Домой» и включи уведомления.</p></div>`;
  gimmiCore.hooks.on('ios:guide', ({ host, ua } = {}) => {
    if (host) host.innerHTML = String(view(modern(ua)));
  });
})();
