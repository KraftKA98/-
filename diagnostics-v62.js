// Only categorical technical data; never forward messages, stacks, URLs or user IDs.
const diagnosticCodesV62 = new Set([
  'js_error',
  'promise_error',
  'api_error',
  'network_error',
  'slow_api',
  'feed_failure',
  'feed_timeout',
  'resource_error',
  'caught_error',
  'timeout'
]);
/* ГИММИ 156 (AUD-022): версия выпуска берётся из сборки (meta gimmi-version); сервер 156 принимает любой номер N.N.N. */
function diagnosticReleaseV62() {
  try {
    return document.querySelector('meta[name="gimmi-version"]')?.content || '156.0.0';
  } catch {
    return '156.0.0';
  }
}
let diagnosticModulesV62 = false;
let diagnosticSentV62 = 0,
  diagnosticTimerV62 = null,
  diagnosticBusyV62 = false;
const diagnosticQueueV62 = [],
  diagnosticSeenV62 = new Set(),
  diagnosticLocalV62 = [];
function diagnosticPhaseV62() {
  try {
    return (
      { home: 'home', catalog: 'catalog', activity: 'activity', inbox: 'chats', chats: 'chats', profile: 'profile' }[
        mode
      ] || 'other'
    );
  } catch {
    return 'other';
  }
}
function recordDiagnosticV62(code, module = '', fn = '') {
  if (!diagnosticCodesV62.has(code) || diagnosticLocalV62.length >= 8) return;
  const phase = diagnosticPhaseV62(),
    key = code + ':' + phase + ':' + module + ':' + fn;
  if (diagnosticSeenV62.has(key)) return;
  diagnosticSeenV62.add(key);
  const item = {
    code,
    phase,
    agent:
      /Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Android|Edg/.test(navigator.userAgent) ? 'safari' : 'other',
    version: diagnosticReleaseV62()
  };
  if (module) item.module = module;
  if (fn) item.fn = fn;
  diagnosticQueueV62.push(item);
  diagnosticLocalV62.push({ ...item, at: new Date().toISOString() });
  clearTimeout(diagnosticTimerV62);
  diagnosticTimerV62 = setTimeout(flushDiagnosticsV62, 2500);
}
async function flushDiagnosticsV62() {
  diagnosticTimerV62 = null;
  if (diagnosticBusyV62 || !diagnosticQueueV62.length || navigator.onLine === false) return;
  try {
    if (!db || !configured) return;
  } catch {
    return;
  }
  diagnosticBusyV62 = true;
  try {
    if (!(await launchServerAvailableV62())) {
      diagnosticQueueV62.length = 0;
      return;
    }
    while (diagnosticQueueV62.length && diagnosticSentV62 < 8) {
      const item = diagnosticQueueV62.shift();
      if (!diagnosticModulesV62) {
        if (item.code === 'caught_error' || item.code === 'timeout') continue;
        delete item.module;
        delete item.fn;
      }
      if (!diagnosticVersionsV62.includes(item.version) && !diagnosticVersionsV62.includes('*')) continue;
      diagnosticSentV62++;
      try {
        await loadDeadlineV601(db.rpc('gimi_launch_v62', { p_action: 'record', p_data: item }), 5000);
      } catch {
        /* Observability must never block or recursively report its own failure. */
      }
    }
  } finally {
    diagnosticBusyV62 = false;
  }
}
/* CL2-ADM-08: для api_error и slow_api — имя функции или таблицы (последний сегмент пути, только идентификатор)
   и класс ответа (http-401/403/404/409/4xx/5xx). Это имена кода, не данные пользователя; адрес целиком не пишется. */
function diagnosticTargetV157(url) {
  const p = url.pathname;
  let m =
    p.match(/\/rest\/v1\/rpc\/([A-Za-z_][A-Za-z0-9_]{0,59})$/) || p.match(/\/rest\/v1\/([A-Za-z_][A-Za-z0-9_]{0,59})$/);
  if (m) return m[1];
  m = p.match(/\/functions\/v1\/([a-z0-9][a-z0-9-]{0,58})/);
  if (m) return m[1].replace(/-/g, '_');
  if (/\/storage\/v1\//.test(p)) return 'storage';
  if (/\/auth\/v1\//.test(p)) return 'auth';
  return '';
}
function diagnosticStatusV157(status) {
  return !status
    ? ''
    : [401, 403, 404, 409, 429].includes(status)
      ? 'http-' + status
      : status >= 500
        ? 'http-5xx'
        : 'http-4xx';
}
/* Новый аудит, п. 587: человек сам выходит на этом устройстве («Выйти», удаление аккаунта). Пока запрос выхода в пути и
   ещё 5 секунд после него, отказ «сеанс завершён» на запросы, отправленные раньше, ожидаем: вход закрыл он сам. */
let leavingV164 = 0;
async function fetchDiagnosticsV62(input, init) {
  const start = performance.now();
  let telemetry = false,
    rest = false,
    leave = false,
    target = '';
  try {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    telemetry = url.pathname.endsWith('/rpc/gimi_launch_v62');
    rest = url.pathname.includes('/rest/v1/');
    leave = url.pathname.endsWith('/auth/v1/logout');
    target = diagnosticTargetV157(url);
  } catch {
    /* ignore: адрес без разбора — запишем без имени */
  }
  if (leave) leavingV164 = Infinity;
  try {
    const response = await fetch(input, init);
    /* Новый аудит, пп. 567, 587: сервер отказал запросу целиком — нужен код второго шага (mfa_required) или сеанс закрыт
       с другого устройства (session_ended). Сообщаем странице: mfa-v144.js спросит код или откроет вход. */
    if (rest && response.status === 403)
      response
        .clone()
        .json()
        .then(
          body =>
            (body?.hint === 'mfa_required' || body?.hint === 'consent_revoked' || (body?.hint === 'session_ended' && Date.now() - leavingV164 > 5000)) &&
            document.dispatchEvent(new CustomEvent('gimmi:access', { detail: body.hint })),
          () => false /* ignore: тело ответа не разобрано — значит, это не отказ проверки входа */
        );
    if (!telemetry) {
      if (response.status >= 400) recordDiagnosticV62('api_error', diagnosticStatusV157(response.status), target);
      else if (performance.now() - start > 10000) recordDiagnosticV62('slow_api', 'slow', target);
    }
    return response;
  } catch (error) {
    if (!telemetry && error?.name !== 'AbortError') recordDiagnosticV62('network_error');
    throw error;
  } finally {
    if (leave) leavingV164 = Date.now();
  }
}
/* ГИММИ 158 (AUDIT-080): место ошибки — имя файла сборки своего сайта без пути и номер строки (это код, не данные человека).
   Чужие скрипты и расширения браузера не пишутся. */
const diagnosticWhereV158 = (file, line) => {
  try {
    const u = new URL(String(file || ''), location.href);
    if (u.origin !== location.origin) return ['', ''];
    const name = (u.pathname.split('/').pop() || '').replace(/\.js$/, '').toLowerCase();
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(name)
      ? [name, Number.isInteger(line) && line > 0 && line < 1e7 ? 'L' + line : '']
      : ['', ''];
  } catch (e) {
    return ['', ''];
  }
};
window.addEventListener(
  'error',
  event => {
    const target = event.target;
    if (target && target !== window && target.tagName) {
      if (['SCRIPT', 'LINK'].includes(target.tagName)) recordDiagnosticV62('resource_error');
      return;
    }
    const at = diagnosticWhereV158(event.filename, event.lineno);
    recordDiagnosticV62('js_error', at[0], at[1]);
  },
  true
);
window.addEventListener('unhandledrejection', event => {
  const m = String(event.reason?.stack || '').match(/(https?:\/\/[^\s)]+?):(\d+):\d+/);
  const at = m ? diagnosticWhereV158(m[1], +m[2]) : ['', ''];
  recordDiagnosticV62('promise_error', at[0], at[1]);
});
window.addEventListener('online', () => {
  if (diagnosticQueueV62.length) void flushDiagnosticsV62();
});

let diagnosticVersionsV62 = [];
let launchServerReadyV62 = null,
  launchServerCheckV62 = null;
async function launchServerAvailableV62(force = false) {
  if (launchServerCheckV62) return launchServerCheckV62;
  if (!force && launchServerReadyV62 !== null) return launchServerReadyV62;
  launchServerCheckV62 = (async () => {
    try {
      const r = await loadDeadlineV601(db.rpc('gimi_launch_v62', { p_action: 'capabilities', p_data: {} }), 5000);
      diagnosticVersionsV62 =
        r.data?.any_version === true
          ? ['*']
          : Array.isArray(r.data?.supported_versions)
            ? r.data.supported_versions
            : [r.data?.version];
      diagnosticModulesV62 = r.data?.modules === true;
      return (launchServerReadyV62 = !r.error && r.data?.version === '62.0.0' && r.data?.diagnostics === true);
    } catch {
      return (launchServerReadyV62 = false);
    } finally {
      launchServerCheckV62 = null;
    }
  })();
  return launchServerCheckV62;
}
/* ГИММИ 156 (AUD-022): reportError(код, модуль, функция[, ошибка]) — общий журнал перехваченных ошибок по модулям.
   Отправляются только категория, имя модуля (файл без расширения) и имя функции: без текста сообщения, стека, адреса
   и id пользователя. Ошибка (4-й аргумент) нужна только чтобы отличить сеть и таймаут от ошибки кода; отмена не пишется.
   Не больше 8 событий за загрузку страницы, одинаковые (категория+раздел+модуль+функция) — один раз.
   Стандартный window.reportError(ошибка) продолжает работать: вызов с объектом ошибки передаётся встроенной функции. */
const nativeReportErrorV156 = typeof window.reportError === 'function' ? window.reportError.bind(window) : null;
// Объявление через var (а не function): иначе подъём объявления заменил бы встроенную функцию до того, как её сохранили.
var reportError = function (code, module, fn, error) {
  if (typeof code !== 'string') {
    if (nativeReportErrorV156) return nativeReportErrorV156(code);
    return;
  }
  try {
    if (error && error.name === 'AbortError') return;
    const text = String(error?.message || '');
    if (error && (error.name === 'TimeoutError' || error.name === 'LoadTimeoutError')) code = 'timeout';
    else if (error instanceof TypeError && /Failed to fetch|NetworkError|Load failed|network/i.test(text))
      code = 'network_error';
    if (!diagnosticCodesV62.has(code)) code = 'caught_error';
    const m = String(module || '')
        .toLowerCase()
        .replace(/\.js$/, ''),
      f = String(fn || '');
    recordDiagnosticV62(
      code,
      /^[a-z0-9][a-z0-9-]{0,39}$/.test(m) ? m : '',
      /^[A-Za-z_$][A-Za-z0-9_$]{0,59}$/.test(f) ? f : ''
    );
  } catch {
    /* журнал ошибок не должен ломать работу */
  }
};
