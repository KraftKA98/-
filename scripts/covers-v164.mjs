// Обложки ГИММИ для соцсетей, мессенджеров и историй (аудит, п. 010 и 017). Правила — brand.html, раздел «Обложки».
// Один шаблон: знак и надпись сверху слева, метка раздела, заголовок шрифтом Manrope в две строки, пояснение.
// Запуск вручную после правки текста: node scripts/covers-v164.mjs [имя] → icon/<файл>.
// build-seo.mjs копирует обложку «Продавцам» в prodavcam/cover.png (адрес обложки в разметке не меняется).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
// Палитра вместо полного цвета: обложка весит десятки килобайт, а не 570 (новый аудит, п. 613: не больше 100 КБ).
const squeeze = png => createRequire(import.meta.url)('sharp')(png).png({ palette: true, colours: 256, dither: 0.6, effort: 10 }).toBuffer();
const root = new URL('../', import.meta.url);

const COVERS = {
  prodavcam: {
    file: 'icon/og-prodavcam.png', size: [1200, 630], dark: true,
    kicker: 'ПРОДАВЦАМ', title: 'Покупатели уже хотят<br>купить твой товар',
    sub: 'Смотри спрос в своём городе · предлагай цену', note: 'Регистрация и предложения бесплатны, комиссии с продажи нет'
  },
  // 164.3.89 (п. 275): ссылка на желание, автор которого не разрешил отдельную страницу, — без названия, цены и города.
  wish: {
    file: 'icon/og-wish.png', size: [1200, 630], dark: false,
    kicker: 'ЖЕЛАНИЕ ПОКУПАТЕЛЯ', title: 'Желание на ГИММИ',
    sub: 'Открой, посмотри и предложи свой вариант.', note: 'Покупатель ждёт предложений продавцов'
  },
  // Новый аудит, п. 613: пять общих страниц open/<вид>/ — без имён и названий, только что это за ссылка.
  meet: {
    file: 'icon/og-meet.png', size: [1200, 630], dark: false,
    kicker: 'ИДЁМ ВМЕСТЕ', title: 'Тебя зовут на встречу',
    sub: 'Когда, где и сколько людей уже собралось.', note: 'Отметить интерес можно бесплатно'
  },
  crowd: {
    file: 'icon/og-crowd.png', size: [1200, 630], dark: false,
    kicker: 'СОВМЕСТНАЯ ПОКУПКА', title: 'Купим вместе дешевле?',
    sub: 'Чем больше покупателей, тем ниже цена за штуку.', note: 'Участие не обязывает покупать'
  },
  seller: {
    file: 'icon/og-seller.png', size: [1200, 630], dark: false,
    kicker: 'ПРОФИЛЬ', title: 'Профиль на ГИММИ',
    sub: 'Отзывы, рейтинг и предложения.', note: 'Посмотри, с кем имеешь дело'
  },
  store: {
    file: 'icon/og-store.png', size: [1200, 630], dark: false,
    kicker: 'ВИТРИНА МАГАЗИНА', title: 'Витрина на ГИММИ',
    sub: 'Товары и цены в одном месте.', note: 'Посмотреть можно без входа'
  },
  invite: {
    file: 'icon/og-invite.png', size: [1200, 630], dark: true,
    kicker: 'ТЕБЯ ЗОВЁТ ПОКУПАТЕЛЬ', title: 'У тебя есть такое?<br>Предложи цену',
    sub: 'Покупатель написал, что ищет, и ждёт твоего ответа.', note: 'Отправить предложение бесплатно'
  },
  // Вертикальная обложка: сверху 250 и снизу 340 точек пусты — там историю закрывают кнопки приложения.
  story: {
    file: 'icon/cover-story.png', size: [1080, 1920], dark: false,
    title: 'Не ищи.<br>Просто пожелай.', sub: 'Напиши, что хочешь купить, —<br>продавцы сами предложат цену.'
  }
};

const font = f => readFileSync(new URL('fonts/' + f, root)).toString('base64');
const source = readFileSync(new URL('icon/logo.svg', root), 'utf8');
// На тёмном фоне знак и надпись белые, точка остаётся золотой; на светлом — цвета из icon/logo.svg.
const white = source.replace(/fill="#[0-9a-f]{6}"/gi, m => m.includes('c9a25a') ? m : 'fill="#ffffff"');
const fonts = `@font-face{font-family:M;src:url(data:font/woff2;base64,${font('manrope-cyrillic-wght-normal.woff2')}) format('woff2');font-weight:200 800;unicode-range:U+0400-04FF}
@font-face{font-family:M;src:url(data:font/woff2;base64,${font('manrope-latin-wght-normal.woff2')}) format('woff2');font-weight:200 800}`;
const wide = `body{padding:96px 70px 0}.logo{margin-bottom:56px}.logo,.logo svg{height:54px}
.kicker{font-size:26px;margin-bottom:14px}h1{font-size:64px;line-height:1.12;letter-spacing:-.01em;margin-bottom:26px}
.sub{font-size:28px;margin-bottom:14px}.note{font-size:22px}`;
const tall = `body{padding:270px 84px 0}.logo{margin-bottom:560px}.logo,.logo svg{height:96px}
.kicker{font-size:38px;margin-bottom:24px}h1{font-size:108px;line-height:1.1;letter-spacing:-.02em;margin-bottom:52px}
.sub{font-size:46px;line-height:1.4;margin-bottom:28px}.note{font-size:34px}`;

function html({ size: [w, h], dark, kicker, title, sub, note }) {
  const colors = dark
    ? 'body{color:#fff;background:linear-gradient(135deg,#2f4a3a 0%,#1f3327 100%)}.kicker{color:#c9a25a}.sub{color:#e6ebe3}.note{color:#a9d1b4}'
    : 'body{color:#1b221d;background:#f4f1e8}.kicker{color:#2f4a3a}.sub{color:#5f6b60}.note{color:#2f5a3d}';
  return `<!doctype html><meta charset="utf-8"><style>${fonts}
*{margin:0;box-sizing:border-box}body{width:${w}px;height:${h}px;font-family:M,sans-serif}.logo svg{width:auto}
.kicker{font-weight:750;letter-spacing:.06em}h1{font-weight:800}.sub,.note{font-weight:500}
${h > w ? tall : wide}${colors}</style><div class="logo">${dark ? white : source}</div>${kicker ? `<div class="kicker">${kicker}</div>` : ''}
<h1>${title}</h1>
<div class="sub">${sub}</div>
${note ? `<div class="note">${note}</div>` : ''}`;
}

const only = process.argv[2];
if (only && !COVERS[only]) throw Error('Нет такой обложки. Есть: ' + Object.keys(COVERS).join(', '));
const browser = await chromium.launch();
for (const [name, cover] of Object.entries(COVERS)) {
  if (only && only !== name) continue;
  const [width, height] = cover.size;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(html(cover));
  await page.evaluate(() => document.fonts.ready);
  const bad = await page.evaluate(([h, lines]) => {
    const title = document.querySelector('h1'), row = parseFloat(getComputedStyle(title).lineHeight);
    return document.body.scrollHeight > h || Math.round(title.offsetHeight / row) > lines
      || [...document.querySelectorAll('h1,.sub,.note')].some(e => e.scrollWidth > e.clientWidth);
  }, [height, cover.title.split('<br>').length]);
  if (bad) throw Error(name + ': текст обложки не помещается');
  writeFileSync(new URL(cover.file, root), await squeeze(await page.screenshot({ type: 'png' })));
  await page.close();
  console.log(cover.file + ' готов');
}
await browser.close();
