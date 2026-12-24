// ГИММИ 164.3.92 (аудит, п. 092): собранных файлов в репозитории нет, сайт собирает «Deploy Pages v151». Без сети.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { builtFiles, isBuilt } from '../../scripts/ci/built-files-v164.mjs';
import { history, intact } from '../../scripts/ci/lazy-history-v164.mjs';

process.chdir(new URL('../../', import.meta.url).pathname);
let passed = 0;
const ok = (name, value, detail) => { assert.ok(value, name + (detail === undefined ? '' : ': ' + JSON.stringify(detail))); passed++; console.log('ok   ' + name); };
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });

ok('собранных файлов нет в git', !git('ls-files').split('\n').some(isBuilt));
ok('исходники не считаются собранными', !['index.src.html', 'design.src.html', 'brand.src.html', 'sw.src.js', 'release.json', 'config.js', 'core-helpers-v156.js', '404.html', 'offline.html'].some(isBuilt));
ok('сборка создала страницу, служебный сценарий, стили, скрипты и разделы', ['index.html', 'design.html', 'brand.html', 'sw.js', 'version.json', 'performance.json', 'lazy/manifest.json'].every(f => builtFiles().includes(f)) && builtFiles().filter(f => /^bundle-/.test(f)).length >= 6);
const version = JSON.parse(readFileSync('version.json', 'utf8')), release = JSON.parse(readFileSync('release.json', 'utf8'));
ok('version.json называет коммит, из которого собран сайт', version.commit === git('rev-parse', 'HEAD').trim() && !('commit' in release), version.commit);
ok('sw.js собран из sw.src.js с номером сборки', readFileSync('sw.js', 'utf8') === readFileSync('sw.src.js', 'utf8').replace("'gimi-pwa-dev'", `'gimi-pwa-${version.build}'`));

// Файлы прежних версий для вкладок, открытых до выпуска
const file = (name, text) => { const body = Buffer.from(text); return [`lazy/${name}-${createHash('sha256').update(body).digest('hex').slice(0, 10)}.js`, body]; };
const a = file('meet-v101', 'a'), b = file('market-v156', 'b'), c = file('meet-v101', 'c'), all = new Map([a, b, c]);
const site = (versions, files = all) => async path => (path === 'lazy/manifest.json' ? versions && Buffer.from(JSON.stringify({ versions })) : files.get(path) || null);
const names = (...x) => x.map(([n]) => n);
let got = await history(site([{ version: '164.3.91', files: names(a, b) }, { version: '164.3.90', files: names(c, b) }]));
ok('берёт обе прежние версии, общий файл — один раз', got.versions.length === 2 && got.files.size === 3 && !got.lost.length);
got = await history(site([{ version: '164.3.91', files: names(a) }, { version: '164.3.90', files: names(c) }], new Map([a, [c[0], Buffer.from('подмена')]])));
ok('файл с чужим содержимым не берёт, и его версию тоже', got.versions.map(v => v.version).join() === '164.3.91' && got.lost.join() === c[0] && !got.files.has(c[0]));
got = await history(site([{ version: '164.3.91', files: ['lazy/../../x-0123456789.js'] }, { version: 'x', files: [] }, { version: '164.3.90', files: 'нет' }]));
ok('чужие пути и повреждённый журнал не принимает', !got.versions.length && !got.files.size);
got = await history(site(null));
ok('журнала нет — собираем без прежних версий', !got.versions.length && !got.lost.length);
ok('отпечаток сверяется с содержимым', intact(...a) && !intact(a[0], b[1]) && !intact('sw.js', a[1]));

// Порядок в задачах GitHub
const flow = name => readFileSync('.github/workflows/' + name, 'utf8'), deploy = flow('deploy-pages-v151.yml');
const order = ['lazy-history-v164.mjs; fi', 'node build.mjs\n', 'node build-seo.mjs', 'pages-site-v156.mjs ../site', 'uses: actions/deploy-pages@'].map(x => deploy.indexOf(x));
ok('публикация: прежние версии → сборка → страницы желаний → список файлов → сайт', order.every((x, i) => x > 0 && (!i || x > order[i - 1])), order);
ok('дымовой тест собирает сайт сам', /node build\.mjs[\s\S]*smoke-live-db-v164\.cjs/.test(flow('ci-v151.yml')));
console.log(`build_v164: пройдено ${passed}`);
