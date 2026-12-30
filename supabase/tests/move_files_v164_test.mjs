// Проверяем реальную распаковку копии и сверку файлов, без базы и сети.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, renameSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.chdir(new URL('../../', import.meta.url).pathname);
const tmp = mkdtempSync(join(tmpdir(), 'gimmi-move-files-'));
try {
  const src = join(tmp, 'source'), dst = join(tmp, 'target'), archive = join(tmp, 'backup.tar');
  mkdirSync(src); mkdirSync(dst); mkdirSync(join(src, 'bucket 1'));
  const name = 'bucket 1/фото\n1.dat';
  const original = Buffer.from([0, 1, 255]);
  writeFileSync(join(src, name), original);
  writeFileSync(join(src, 'empty'), '');
  execFileSync('tar', ['-C', src, '-cf', archive, '.']);
  const restore = () => execFileSync('tar', ['-C', dst, '-xf', archive]);
  restore();
  const manifest = dir => execFileSync('scripts/move-files-manifest-v164.sh', [dir], { encoding: 'utf8' });
  const expected = manifest(src);
  assert.match(expected, /^files\|count\|2\nfiles\|sha256\|[a-f0-9]{64}\n$/);
  assert.equal(manifest(dst), expected, 'независимо восстановленная копия совпадает');
  writeFileSync(join(dst, name), Buffer.from([0, 2, 255]));
  assert.notEqual(manifest(dst), expected, 'подмена при том же размере');
  restore();
  rmSync(join(dst, 'empty'));
  assert.notEqual(manifest(dst), expected, 'потеря пустого файла');
  restore();
  writeFileSync(join(dst, 'extra'), '');
  assert.notEqual(manifest(dst), expected, 'лишний файл');
  rmSync(join(dst, 'extra'));
  renameSync(join(dst, name), join(dst, 'renamed'));
  assert.notEqual(manifest(dst), expected, 'путь входит в хэш');
  renameSync(join(dst, 'renamed'), join(dst, name));
  assert.equal(manifest(src), expected, 'оригинал не менялся');
  assert.equal(manifest(dst), expected, 'после возврата совпадает');
  symlinkSync(src, join(tmp, 'alias'));
  mkdirSync(join(src, 'nested'));
  const compare = (a, b) => spawnSync('scripts/move-compare-v164.sh', ['unused', 'unused', a, b], { encoding: 'utf8' });
  for (const [a, b] of [[src, src], [src, join(tmp, 'alias')], [src, join(src, 'nested')], [join(src, 'nested'), src]]) {
    const r = compare(a, b);
    assert.equal(r.status, 2, 'сравнение с тем же или вложенным каталогом недопустимо');
    assert.match(r.stderr, /два независимых/);
  }
  assert.equal(compare(src, join(tmp,'missing')).status, 2, 'не существующий каталог не считается пустой копией');
  symlinkSync(join(src, 'empty'), join(dst, 'link'));
  const symlink = spawnSync('scripts/move-files-manifest-v164.sh', [dst], { encoding: 'utf8' });
  assert.equal(symlink.status, 2, 'символическая ссылка не должна молча пропускаться');
  assert.match(symlink.stderr, /не являющийся обычным файлом/);
  assert.equal(symlink.stdout, '');
  console.log('move_files_v164: независимая распаковка, подмена/потеря/лишний файл/новый путь, недоступные и совпадающие деревья — OK');
} finally { rmSync(tmp, { recursive: true, force: true }); }
