// ГИММИ 164.3.32 (аудит, п. 093): статический анализ JS в CI — только правила-ошибки, которые ловят настоящие
// дефекты (сравнение с собой, дубли ключей, недостижимый код и т. п.). Стиль не проверяется.
// Запуск: npx eslint .  (собранные bundle-*, сторонние и служебные файлы исключены)
//
// 164.3.82: «имя нигде не объявлено» (no-undef). Файлы сайта делят одну глобальную область, поэтому известные имена —
// это верхний уровень файлов корня и скрипта index.src.html и присваивания window.имя; список собирается заново при каждом запуске.
import { readFileSync, readdirSync } from 'node:fs';
import * as espree from 'espree'; // разборщик самого ESLint, ставится вместе с ним

const BROWSER = `window self globalThis document navigator location history screen localStorage sessionStorage indexedDB caches crypto
  performance console fetch alert confirm prompt setTimeout clearTimeout setInterval clearInterval requestAnimationFrame
  cancelAnimationFrame requestIdleCallback cancelIdleCallback queueMicrotask structuredClone getComputedStyle matchMedia getSelection
  addEventListener removeEventListener dispatchEvent postMessage reportError innerWidth innerHeight scrollX scrollY scrollTo scrollBy
  pageYOffset devicePixelRatio visualViewport event open close print atob btoa CSS createImageBitmap speechSynthesis
  URL URLSearchParams Blob File FileReader FormData Headers Request Response AbortController AbortSignal WebSocket XMLHttpRequest
  Worker BroadcastChannel MessageChannel Notification TextEncoder TextDecoder CompressionStream DecompressionStream
  Event ErrorEvent CustomEvent KeyboardEvent MouseEvent PointerEvent InputEvent ClipboardEvent DataTransfer EventTarget DOMException DOMParser
  MutationObserver IntersectionObserver ResizeObserver PerformanceObserver Node Element HTMLElement HTMLInputElement
  HTMLTextAreaElement HTMLSelectElement HTMLFormElement HTMLButtonElement HTMLImageElement HTMLDialogElement HTMLAnchorElement
  HTMLCanvasElement HTMLMediaElement NodeFilter Range Image Audio Option Path2D OffscreenCanvas DOMRect
  AudioContext MediaRecorder MediaStream RTCPeerConnection RTCSessionDescription RTCIceCandidate SpeechSynthesisUtterance
  ClipboardItem clients skipWaiting registration importScripts module exports define`.split(/\s+/);

const declared = pattern => !pattern ? [] : pattern.type === 'Identifier' ? [pattern.name]
  : pattern.type === 'ObjectPattern' ? pattern.properties.flatMap(p => declared(p.value || p.argument))
  : pattern.type === 'ArrayPattern' ? pattern.elements.flatMap(declared) : declared(pattern.left || pattern.argument);

function siteNames() {
  const names = new Set(BROWSER);
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  const files = readdirSync(new URL('.', import.meta.url)).filter(f => f.endsWith('.js') && !f.startsWith('bundle-'));
  const page = [...read('index.src.html').matchAll(/<script(?![^>]*\b(?:src|type)=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  for (const text of [...files.map(read), ...page]) {
    for (const node of espree.parse(text, { ecmaVersion: 'latest', sourceType: 'script' }).body) {
      if (node.type === 'VariableDeclaration') node.declarations.flatMap(d => declared(d.id)).forEach(n => names.add(n));
      else if (node.id) names.add(node.id.name);
    }
    for (const m of text.matchAll(/\b(?:window|W|globalThis|self)\.([\w$]+)\s*=(?!=)/g)) names.add(m[1]);
  }
  return Object.fromEntries([...names].map(n => [n, 'writable']));
}

export default [
  { ignores: ['bundle-*', 'node_modules/**', 'vendor/**', 'docs/**', 'biznesu/**', 'prodavtsam/**', 'kategorii/**', '**/*.min.js', 'supabase/functions/**', 'supabase/tests/**', 'scripts/**', 'deploy/**'] },
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 'latest', sourceType: 'script' },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: {
      'no-self-compare': 'error', 'no-dupe-keys': 'error', 'no-duplicate-case': 'error', 'no-dupe-else-if': 'error',
      'no-unreachable': 'error', 'no-sparse-arrays': 'error', 'no-const-assign': 'error',
      'no-unsafe-finally': 'error', 'valid-typeof': 'error', 'use-isnan': 'error', 'no-compare-neg-zero': 'error',
      'no-dupe-class-members': 'error', 'no-unsafe-negation': 'error', 'no-self-assign': 'error', 'getter-return': 'error',
      'no-loss-of-precision': 'error', 'no-constant-binary-expression': 'error', 'no-unsafe-optional-chaining': 'error', 'no-use-before-define': ['error', { variables: false, functions: false, classes: false }]
    }
  },
  // Собранные разделы lazy/ состоят из тех же файлов корня — их отдельно не проверяем.
  { files: ['*.js'], languageOptions: { globals: siteNames() }, rules: { 'no-undef': 'error' } },
  // Старые модули переопределяют глобальные функции (обёртки) — это считает arch-budget (globalWrappers), а не ESLint.
  { files: ['stt/**/*.js'], languageOptions: { sourceType: 'module' } },
  { files: ['**/*.mjs'], languageOptions: { ecmaVersion: 'latest', sourceType: 'module' }, rules: { 'no-self-compare': 'error', 'no-dupe-keys': 'error', 'no-unreachable': 'error', 'no-const-assign': 'error', 'valid-typeof': 'error', 'use-isnan': 'error' } }
];
