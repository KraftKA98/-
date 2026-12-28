/* ГИММИ 164.3.84 (аудит, п. 135): вызов функции из разметки без встроенного скрипта.
   Раньше кнопки писали onclick="showRequest('…')" — ради этого политика содержимого разрешала любой встроенный скрипт
   ('unsafe-inline'), и подставленная в страницу разметка могла выполнить свой код. Теперь это данные:
     <button data-on-click="showRequest('…')">, также data-on-submit, -change, -input, -toggle, -error.
   Строка не выполняется, а разбирается: вызовы функций сайта, строки, числа, объекты, this и event, «()=>следующий вызов».
   Встроенные функции браузера (eval, setTimeout, open…) и произвольные свойства недоступны. Новый аудит, п. 713: из функций
   сайта — только те, что и правда стоят в его кнопках (список собирает scripts/handler-calls-v164.mjs, сборка вшивает его в
   страницу), а для событий без нажатия (картинка не загрузилась, блок раскрылся) — только четыре готовые строки. Обработчик ставится на сам
   элемент при первом событии, поэтому this, event.currentTarget и порядок событий такие же, как у обычного onclick.
   Для нового кода — data-action и gimmiCore.actions.on. */
(() => {
  'use strict';
  const TYPES = ['click', 'submit', 'change', 'input', 'toggle', 'error'];
  const PROPS = new Set(['value', 'checked', 'open', 'target', 'form', 'id', 'name', 'parentElement', 'lastElementChild', 'get', 'getAll', 'preventDefault', 'stopPropagation', 'remove', 'select']);
  const WORDS = { true: true, false: false, null: null, undefined };
  const TOKEN = /\s*(?:('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|(\d+(?:\.\d+)?)|([A-Za-z_$][\w$]*)|(=>|===|[(){}[\],:;.-]))/y;
  const cache = new Map();
  /* Отпечатки разрешённых имён; считает их stamp() в scripts/handler-calls-v164.mjs — менять вместе. */
  const LIST = new Set((document.querySelector('meta[name=gimmi-calls]')?.content || '').match(/.{4}/g));
  const listed = name => { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0; return LIST.has(h.toString(36).slice(-4).padStart(4, '0')); };
  const AUTO = ['fallbackPreviewV58(this)', 'this.remove()', 'if(this.open)progress153(this.lastElementChild)', 'if(this.open)showConsent153(this.lastElementChild)'];

  function tokens(code) {
    const out = [];
    TOKEN.lastIndex = 0;
    while (TOKEN.lastIndex < code.length) {
      const at = TOKEN.lastIndex, m = TOKEN.exec(code);
      if (!m) {
        if (!code.slice(at).trim()) break;
        throw new SyntaxError('Обработчик не разобран: ' + code.slice(at, at + 40));
      }
      out.push(m[1] ? { t: 's', v: m[1].slice(1, -1).replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c)) } : m[2] ? { t: 'n', v: Number(m[2]) } : m[3] ? { t: 'w', v: m[3] } : { t: m[4] });
    }
    return out;
  }

  /* Разбор в функцию от окружения { el, event, имена параметров }. */
  function compile(code) {
    const list = tokens(code);
    let i = 0;
    const peek = (t, k = 0) => list[i + k]?.t === t;
    const take = t => { if (!peek(t)) throw new SyntaxError('Обработчик: ожидалось «' + t + '» — ' + code.slice(0, 80)); return list[i++]; };
    const items = (end, one) => { const out = []; while (!peek(end)) { out.push(one()); if (!peek(end)) take(','); } take(end); return out; };

    function sequence(end) {
      const out = [];
      while (i < list.length && !(end && peek(end))) {
        if (peek(';')) { i++; continue; }
        out.push(value());
        if (i < list.length && !(end && peek(end))) take(';');
      }
      return env => { let r; for (const step of out) r = step(env); return r; };
    }
    function value() {
      const left = single();
      if (!peek('===')) return left;
      i++;
      const right = single();
      return env => left(env) === right(env);
    }
    function arrow(names) {
      take('=>');
      let body;
      if (peek('{')) { i++; body = sequence('}'); take('}'); } else body = value();
      return env => (...args) => { const next = { ...env }; names.forEach((n, k) => { next[n] = args[k]; }); return body(next); };
    }
    function single() {
      const x = list[i++];
      if (!x) throw new SyntaxError('Обработчик оборван: ' + code.slice(0, 80));
      if (x.t === 's' || x.t === 'n') return () => x.v;
      if (x.t === '-') { const n = take('n').v; return () => -n; }
      if (x.t === '[') { const all = items(']', value); return env => all.map(f => f(env)); }
      if (x.t === '{') {
        const all = items('}', () => { const k = list[i++]; take(':'); return [k.v, value()]; });
        return env => Object.fromEntries(all.map(([k, f]) => [k, f(env)]));
      }
      if (x.t === '(') {
        if (peek(')') && peek('=>', 1)) { i++; return arrow([]); }
        const inner = value();
        take(')');
        return inner;
      }
      if (x.t !== 'w') throw new SyntaxError('Обработчик: лишнее «' + x.t + '» — ' + code.slice(0, 80));
      if (x.v === 'return') return value();
      if (x.v === 'if') { take('('); const test = value(); take(')'); const body = value(); return env => (test(env) ? body(env) : undefined); }
      if (peek('=>')) return arrow([x.v]);
      if (Object.hasOwn(WORDS, x.v)) return () => WORDS[x.v];
      return path(x.v);
    }
    /* this.dataset.id, f.get('x'), showRequest('…'), gimiSummaryV122.open('…') */
    function path(name) {
      const steps = [];
      for (;;) {
        if (peek('.')) { i++; steps.push({ prop: take('w').v }); } else if (peek('(')) { i++; steps.push({ args: items(')', value) }); } else break;
      }
      return env => {
        let owner, at, k = 0;
        if (name === 'this') at = env.el;
        else if (Object.hasOwn(env, name) && name !== 'el') at = env[name];
        else {
          at = window[name];
          let full = name;
          if (steps[0]?.prop && typeof at === 'object' && at) { owner = at; full += '.' + steps[0].prop; at = at[steps[0].prop]; k = 1; }
          if (at !== Number && !listed(full)) throw new ReferenceError('Обработчик: ' + full + ' нет в списке функций для разметки — ' + code.slice(0, 80));
          if (!steps[k]?.args || !(own(at) || at === Number)) throw new ReferenceError('Обработчик: нет функции ' + name + ' — ' + code.slice(0, 80));
        }
        for (; k < steps.length; k++) {
          const s = steps[k];
          if (s.args) { at = at.apply(owner, s.args.map(f => f(env))); owner = undefined; continue; }
          owner = at;
          if (s.prop === 'dataset' && steps[k + 1]?.prop) { at = at.dataset[steps[++k].prop]; continue; }
          if (!PROPS.has(s.prop)) throw new TypeError('Обработчик: свойство ' + s.prop + ' недоступно — ' + code.slice(0, 80));
          at = at[s.prop];
        }
        return at;
      };
    }
    const run = sequence();
    if (i < list.length) throw new SyntaxError('Обработчик: лишнее в конце — ' + code.slice(0, 80));
    return run;
  }
  /* Только функции сайта: у встроенных функций браузера вместо текста — [native code]. */
  const own = fn => typeof fn === 'function' && !/\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(fn));

  function parsed(code) {
    let run = cache.get(code);
    if (!run) {
      if (cache.size > 400) cache.clear();
      cache.set(code, run = compile(code));
    }
    return run;
  }

  const bound = new WeakMap();
  function handle(event) {
    const el = event.currentTarget, code = el.getAttribute('data-on-' + event.type);
    /* el.onclick = fn у обычного onclick заменял атрибут — здесь так же. */
    if (!code || typeof el['on' + event.type] === 'function') return;
    if (/^(error|toggle)$/.test(event.type) && !AUTO.includes(code)) throw new ReferenceError('Обработчик без нажатия не из списка — ' + code.slice(0, 80));
    if (parsed(code)({ el, event }) === false) event.preventDefault();
  }
  function arm(event) {
    for (const el of event.composedPath()) {
      if (el === document) break;
      if (!(el instanceof HTMLElement) || !el.hasAttribute('data-on-' + event.type)) continue; // в SVG обработчиков не бывает
      let types = bound.get(el);
      if (!types) bound.set(el, types = new Set());
      if (types.has(event.type)) continue;
      types.add(event.type);
      el.addEventListener(event.type, handle);
    }
  }
  for (const type of TYPES) window.addEventListener(type, arm, true);
  /* Отложенные стили (build.mjs): media="print" → "all" после загрузки. Раньше это делал onload в самой ссылке. */
  document.addEventListener('load', event => { if (event.target.matches?.('link[data-late-v151]')) event.target.media = 'all'; }, true);
  window.gimmiHandlers = Object.freeze({ compile, types: TYPES });
})();
