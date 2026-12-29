import vm from 'node:vm';
// Политика содержимого для страницы: deploy/regru/csp.txt без пояснений и директив, которые не действуют в <meta>.
// 164.3.89 (аудит, п. 197): модель речи на своём хостинге (config.js, speechModelBase) — адреса Hugging Face из политики уходят.
const HUB = 'https://huggingface.co https://*.hf.co https://*.xethub.hf.co ';
export function backendOrigin(config) {
  const window = {};
  vm.runInNewContext(config, { window, URL }, { timeout: 1000 });
  return window.gimmiBackendOrigin(window.HOCHU_CONFIG);
}
export function sitePolicy(text, config) {
  let csp = text.split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#') && !/^(frame-ancestors|upgrade-insecure-requests)\b/.test(line)).join(' ');
  const origin = backendOrigin(config);
  csp = csp.replaceAll("https://vpgzqrwjttyasympoxjm.supabase.co", origin).replaceAll("wss://vpgzqrwjttyasympoxjm.supabase.co", origin.replace(/^https:/, "wss:"));
  const base = (config.match(/^\s*speechModelBase:\s*'([^']*)'/m) || [])[1];
  if (base === undefined) throw Error('config.js: нет строки speechModelBase');
  if (!csp.includes(HUB)) throw Error('deploy/regru/csp.txt: нет адресов Hugging Face — проверь scripts/csp-v164.mjs');
  if (!base) return csp;
  return csp.replace(HUB, /^https:/.test(base) ? new URL(base).origin + ' ' : '');
}
