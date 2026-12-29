import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { backendOrigin, sitePolicy } from '../../scripts/csp-v164.mjs';
const read = f => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const config = read('config.js'), policy = read('deploy/regru/csp.txt');
const old = backendOrigin(config), alt = config.replace(old,'https://api.example.invalid');
assert.equal(backendOrigin(alt),'https://api.example.invalid');
const csp = sitePolicy(policy, alt);
assert(!csp.includes(old));
assert(csp.includes('https://api.example.invalid') && csp.includes('wss://api.example.invalid'));
for (const bad of ['http://api.example.invalid','https://user:pw@api.example.invalid','https://api.example.invalid/rest','https://api.example.invalid?query']) {
  assert.equal(backendOrigin(config.replace(old,bad)),'');
}
const noKey = config.replace(/^\s*supabaseKey: .*$/m,"  supabaseKey: '',");
assert.equal(backendOrigin(noKey),'');
assert(!sitePolicy(policy,noKey).includes(old));
console.log('Backend configuration and CSP checks passed');
