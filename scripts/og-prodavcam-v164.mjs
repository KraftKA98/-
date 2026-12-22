// 164.3.58 (аудит, п. 010): обложка страницы «Продавцам» для соцсетей и мессенджеров — по шаблону icon/og-biznesu.png:
// тёмно-зелёный фон, белый знак ГИММИ, золотая метка раздела, заголовок шрифтом Manrope целиком в две строки.
// Запуск вручную после правки текста: node scripts/og-prodavcam-v164.mjs → icon/og-prodavcam.png (1200×630).
// build-seo.mjs копирует готовый файл в prodavcam/cover.png (адрес обложки в разметке не меняется).
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('../', import.meta.url);
const font = f => readFileSync(new URL('fonts/' + f, root)).toString('base64');
// Знак и надпись — из icon/logo.svg, перекрашенные в белый (на тёмном фоне, как на обложке «Бизнесу»).
const logo = readFileSync(new URL('icon/logo.svg', root), 'utf8').replace(/fill="#[0-9a-f]{6}"/gi, m => m.includes('c9a25a') ? m : 'fill="#ffffff"').replace('<g fill="#ffffff">', '<g fill="#ffffff">');
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:M;src:url(data:font/woff2;base64,${font('manrope-cyrillic-wght-normal.woff2')}) format('woff2');font-weight:200 800;unicode-range:U+0400-04FF}
@font-face{font-family:M;src:url(data:font/woff2;base64,${font('manrope-latin-wght-normal.woff2')}) format('woff2');font-weight:200 800}
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;font-family:M,sans-serif;color:#fff;background:linear-gradient(135deg,#2f4a3a 0%,#1f3327 100%);padding:96px 70px 0}
.logo{height:54px;margin-bottom:56px}.logo svg{height:54px;width:auto}
.kicker{color:#c9a25a;font-weight:750;font-size:26px;letter-spacing:.06em;margin-bottom:14px}
h1{font-size:64px;font-weight:800;line-height:1.12;letter-spacing:-.01em;margin-bottom:26px}
.sub{font-size:28px;font-weight:500;color:#e6ebe3;margin-bottom:14px}.note{font-size:22px;font-weight:500;color:#a9d1b4}
</style><div class="logo">${logo}</div><div class="kicker">ПРОДАВЦАМ</div>
<h1>Покупатели уже хотят<br>купить твой товар</h1>
<div class="sub">Смотри спрос в своём городе · предлагай цену</div>
<div class="note">Регистрация и предложения бесплатны, комиссии с продажи нет</div>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html); await page.evaluate(() => document.fonts.ready);
const overflow = await page.evaluate(() => document.body.scrollHeight > 630 || document.querySelector('h1').getClientRects().length > 2 || [...document.querySelectorAll('h1,.sub,.note')].some(e => e.scrollWidth > e.clientWidth));
if (overflow) throw Error('Текст обложки не помещается');
writeFileSync(new URL('icon/og-prodavcam.png', root), await page.screenshot({ type: 'png' }));
await browser.close();
console.log('icon/og-prodavcam.png готов');
