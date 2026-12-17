// ГИММИ 157 (CL2-FIX-04): защита рабочего проекта от тестов.
// Подключается первой строкой теста: require('./prod-guard.cjs').
// Без GIMMI_ALLOW_PROD=1 любой запрос браузера к рабочему Supabase, который тест пропустил бы в сеть
// (route.continue), обрывается, а прямой непойманный запрос блокируется общим перехватчиком контекста.
const pw = require('playwright');
const PROD = /^https:\/\/vpgzqrwjttyasympoxjm\.supabase\.co\//;
const allowed = process.env.GIMMI_ALLOW_PROD === '1';
let blocked = 0;
function safeRoute(route) {
  return new Proxy(route, {
    get(target, key) {
      if (key === 'continue') return (...a) => {
        if (PROD.test(target.request().url())) { blocked += 1; return target.abort('blockedbyclient'); }
        return target.continue(...a);
      };
      const v = target[key];
      return typeof v === 'function' ? v.bind(target) : v;
    }
  });
}
function wrapRoutes(obj) {
  const route = obj.route.bind(obj);
  obj.route = (url, handler, opts) => route(url, (r, req) => handler(safeRoute(r), req), opts);
  return obj;
}
function wrapPage(page) { return wrapRoutes(page); }
async function wrapContext(ctx) {
  // Нижний уровень: всё, что не перехватил сам тест, к рабочему проекту не уходит.
  await ctx.route(PROD, r => { blocked += 1; return r.abort('blockedbyclient'); });
  wrapRoutes(ctx);
  const np = ctx.newPage.bind(ctx);
  ctx.newPage = async (...a) => wrapPage(await np(...a));
  return ctx;
}
function wrapBrowser(b) {
  const nc = b.newContext.bind(b);
  b.newContext = async (...a) => wrapContext(await nc(...a));
  const np = b.newPage.bind(b);
  b.newPage = async (...a) => { const p = await np(...a); await wrapContext(p.context()); return wrapPage(p); };
  return b;
}
if (!allowed) {
  for (const name of ['chromium', 'webkit', 'firefox']) {
    const t = pw[name]; if (!t || t.__gimmiGuard) continue;
    const launch = t.launch.bind(t);
    t.launch = async (...a) => wrapBrowser(await launch(...a));
    const lpc = t.launchPersistentContext?.bind(t);
    if (lpc) t.launchPersistentContext = async (...a) => wrapContext(await lpc(...a));
    t.__gimmiGuard = true;
  }
  process.on('exit', () => { if (blocked) console.log(`prod-guard: заблокировано запросов к рабочему проекту: ${blocked}`); });
}
module.exports = { allowed, blockedCount: () => blocked };
