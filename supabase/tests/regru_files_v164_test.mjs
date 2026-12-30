// Локальная сверка реального состава публикации с правилами файла Apache; хостинг не изменяется.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
const config = readFileSync('deploy/regru/.htaccess','utf8');
assert.match(config,/^ErrorDocument 404 \/404\.html$/m);
assert.match(config,/AddType text\/plain \.md/);
const rules=[...config.matchAll(/^\s*RewriteRule\s+(\S+)\s+-\s+\[([^\]]+)\]/gm)].map(([,expression,flags])=>[new RegExp(expression,flags.split(',').includes('NC')?'i':''),flags.split(',')]);
// Правила - [F,L] блокируют, - [L] завершают проверку пути. Редирект HTTPS отдельно от запретов.
assert(rules.length>=4);
const blocked=path=>{for(const [re,flags] of rules) if(re.test(path)) { if(flags.includes('F')) return true; if(flags.includes('L')) return false; } return false; };
for(const p of ['README.md','AGENTS.md','scripts/move-export-v164.sh','supabase/migrations/test.sql','deploy/regru/.htaccess','stt/private.md','private.mjs','stt/.git/hidden.mjs']) assert(blocked(p),p+' должен быть недоступен');
assert(!blocked('PHONE_MODEL_LICENSE.md')&&!blocked('stt/ort-wasm-simd-threaded.jsep.mjs'));
const built=spawnSync(process.execPath,['build.mjs'],{encoding:'utf8'}); assert.equal(built.status,0,built.stderr);
const dir=mkdtempSync(join(tmpdir(),'gimmi-regru-'));
try {
  const out=spawnSync(process.execPath,['scripts/ci/pages-site-v156.mjs',dir],{encoding:'utf8'});
  assert.equal(out.status,0,out.stderr);
  const files=readdirSync(dir,{withFileTypes:true,recursive:true}).filter(x=>x.isFile()).map(x=>join(x.parentPath||x.path,x.name).slice(dir.length+1)).filter(x=>x!=='.nojekyll');
  assert(files.includes('404.html')); assert(files.includes('PHONE_MODEL_LICENSE.md')); assert(files.some(p=>/^stt\/.+\.mjs$/.test(p)));
  const forbidden=files.filter(blocked); assert.deepEqual(forbidden,[],'Файлы сайта перекрыты правилами хостинга');
  console.log(`ok: ${files.length} публикуемых файлов не блокируются; служебные пути закрыты`);
} finally { rmSync(dir,{recursive:true,force:true}); }
