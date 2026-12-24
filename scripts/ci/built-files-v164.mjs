// ГИММИ 164.3.92 (аудит, п. 092): файлы, которые создаёт build.mjs. В репозитории их нет: сайт собирает задача «Deploy Pages v151»
// из проверенного коммита, на компьютере разработчика — node build.mjs. Тот же список — в .gitignore (сверяет check-site-v151.mjs).
import { existsSync, readdirSync } from 'node:fs';

const BUILT = [/^index\.html$/, /^(?:design|brand)\.html$/, /^sw\.js$/, /^(?:version|performance)\.json$/, /^bundle-\d+-[0-9a-f]{10}\.(?:js|css)$/, /^lazy\/(?:manifest\.json|[\w.-]+-[0-9a-f]{10}\.js)$/];
export const isBuilt = file => BUILT.some(re => re.test(file));
export const builtFiles = (root = '.') => [...readdirSync(root), ...(existsSync(root + '/lazy') ? readdirSync(root + '/lazy').map(f => 'lazy/' + f) : [])].filter(isBuilt).sort();
