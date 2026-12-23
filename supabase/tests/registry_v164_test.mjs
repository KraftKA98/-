// ГИММИ 164.3.85 (аудит, п. 175, 187, 191): реестры переключателей и обработок сходятся с кодом и документами,
// а проверка действительно ловит расхождения.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flagProblems, outsideHosts, registryProblems } from '../../scripts/doc-flags-v164.mjs';
const root = new URL('../../', import.meta.url), read = p => readFileSync(new URL(p, root), 'utf8');

assert.deepEqual([...flagProblems(), ...registryProblems()], [], 'расхождения в реестрах');
const flags = JSON.parse(read('docs-src/feature-flags.json')).flags, copy = () => structuredClone(flags);
const doc = slug => read(`docs-src/${slug}.html`), has = (list, re) => assert.ok(list.some(x => re.test(x)), `${re}: ${list.join(' | ') || 'пусто'}`);

let f = copy(); f.find(x => x.key === 'payments').state = 'on';
has(flagProblems(f), /payments: включено, а в terms/);
f = copy(); f.find(x => x.key === 'phone_auth').state = 'on';
has(flagProblems(f), /phone_auth: в config\.js состояние другое/); has(flagProblems(f), /phone_auth: функция включена, а в документах нет/);
has(flagProblems(copy(), slug => slug === 'terms' ? doc(slug).replace('не продаются', 'продаются') : doc(slug)), /payments: выключено, а в terms/);
has(flagProblems(copy(), slug => slug === 'rules' ? doc(slug) + '<p>Вход через новый сервис не подключён.</p>' : doc(slug)), /rules: фраза без переключателя/);
f = copy().filter(x => x.key !== 'inn_lookup'); has(flagProblems(f), /ключ DADATA_API_KEY не описан/);
f = copy().filter(x => x.key !== 'choice_reason'); has(flagProblems(f), /переключатель choice_reason не описан/);
has(registryProblems(read('docs/data-registry.md').replaceAll('`api.openai.com`', '')), /api\.openai\.com не описан/);
assert.ok(outsideHosts().size >= 15);

// П. 187: без переключателя черновик продавца не уходит во внешнюю модель.
const draft = read('supabase/functions/hochu-sales-ai-v27/index.ts');
assert.match(draft, /SELLER_AI_DRAFT_ENABLED'\)==='true'\?Deno\.env\.get\('OPENAI_API_KEY'\):''/);
assert.ok(draft.indexOf('SELLER_AI_DRAFT_ENABLED') < draft.indexOf('api.openai.com'));
console.log(`registry_v164: переключателей ${flags.length}, внешних адресов ${outsideHosts().size}`);
