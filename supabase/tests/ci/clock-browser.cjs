// ГИММИ (DEV-004): часы браузера для проверок со сдвинутым временем (scripts/ci/clock-stand-v164.sh подключает через NODE_OPTIONS).
// Сам браузер под libfaketime подвисает (ожидания потоков), поэтому он идёт по настоящим часам, а Date в каждой странице
// сдвинут ровно на столько же, на сколько сдвинуты база и node. Фоновый поток (service worker) остаётся на настоящих часах.
const fs = require('fs');
const offset = () => Number(fs.readFileSync(process.env.FAKETIME_TIMESTAMP_FILE, 'utf8')) * 1000;
const shift = ms => {
  const Real = Date, now = () => Real.now() + ms;
  const Shifted = function Date(...args) { return new.target ? Reflect.construct(Real, args.length ? args : [now()], new.target === Shifted ? Real : new.target) : new Real(now()).toString(); };
  Shifted.prototype = Real.prototype; Real.prototype.constructor = Shifted;
  Object.assign(Shifted, { now, parse: Real.parse, UTC: Real.UTC }); window.Date = Shifted;
};
let pw = null;
try { pw = require(require.resolve('playwright', { paths: [process.cwd(), ...(process.env.NODE_PATH || '').split(':').filter(Boolean)] })); } catch (e) { /* ignore: модульным тестам и тестам базы браузер не нужен */ }
for (const kind of pw ? ['chromium', 'webkit', 'firefox'] : []) {
  const type = pw[kind], launch = type.launch.bind(type), keep = type.launchPersistentContext.bind(type);
  const real = (options = {}) => ({ ...options, env: { ...process.env, ...options.env, LD_PRELOAD: '' } });
  const clock = async context => { await context.addInitScript(shift, offset()); return context; };
  type.launch = async options => {
    const browser = await launch(real(options)), open = browser.newContext.bind(browser);
    browser.newContext = async o => clock(await open(o));
    // Отдельная страница без контекста: контекст создаём сами и закрываем вместе со страницей.
    browser.newPage = async o => { const context = await browser.newContext(o), page = await context.newPage(); page.once('close', () => context.close().catch(() => { /* ignore: браузер уже закрыт */ })); return page; };
    return browser;
  };
  type.launchPersistentContext = async (dir, options) => clock(await keep(dir, real(options)));
}
