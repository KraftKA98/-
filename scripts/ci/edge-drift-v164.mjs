// Проверяем список развёрнутых функций из Management API, а не только наличие записей в локальном lock.
// Совпадение отпечатка подтверждает контролируемое развёртывание; намеренно отложенный новый код описывается в note.
export function edgeProblems(lock, deployed, sourceExists) {
  if (!Array.isArray(deployed)) return ['список серверных функций не прочитан'];
  const problems = [], seen = new Set();
  for (const f of deployed) {
    if (!f || typeof f.slug !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(f.slug)) {
      problems.push('неверная запись в списке серверных функций');
      continue;
    }
    const slug = f.slug;
    if (seen.has(slug)) problems.push(`функция ${slug} повторяется в списке Management API`);
    seen.add(slug);
    if (!sourceExists(slug)) problems.push(`функция ${slug} развёрнута, но её нет в репозитории`);
    const want = lock.functions?.[slug];
    if (!want) {
      problems.push(`функции ${slug} нет в deployed.lock.json`);
      continue;
    }
    if (!/^[0-9a-f]{64}$/.test(f.ezbr_sha256 || '') || want.ezbr_sha256 !== f.ezbr_sha256) problems.push(`функция ${slug}: отпечаток не совпадает с lock`);
    if (want.verify_jwt !== f.verify_jwt) problems.push(`функция ${slug}: verify_jwt не совпадает с lock`);
    if (!Number.isInteger(f.version) || want.version !== f.version) problems.push(`функция ${slug}: номер развёртывания не совпадает с lock`);
  }
  for (const slug of Object.keys(lock.functions || {})) if (!seen.has(slug)) problems.push(`функция ${slug} есть в lock, но не развёрнута`);
  for (const slug of Object.keys(lock.not_deployed || {})) if (seen.has(slug)) problems.push(`функция ${slug} отмечена в lock как неразвёрнутая, но развёрнута`);
  return problems;
}
