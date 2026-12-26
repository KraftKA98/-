// hochu-delete-account-v31: один проход очереди удаления аккаунтов. Чистая логика без сети — используется функцией (index.ts) и тестами.
// Новый аудит, п. 537: при сбое шага в базу и в журнал уходит короткий код настоящей причины (storage_503, auth_timeout,
// db_purge_500…). В коде только название шага и код ответа: ни имён файлов, ни почты, ни идентификатора человека.

// Код причины из исключения: принимается только короткий код из букв, цифр и подчёркиваний.
export const codeOf = e => { const m = String(e?.message || ''); return /^[a-z0-9_]{1,40}$/.test(m) ? m : 'processing_step_failed'; };
// Сбой запроса шага → код: <шаг>_<код ответа>, <шаг>_timeout или <шаг>_network.
export const failCode = (step, e) => step + '_' + (Number(e?.status) || (e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network'));

// rpc(action, data) → данные или исключение с кодом; removeFiles(bucket, paths) → исключение с кодом при сбое;
// removeUser(id) → { ok, status }. Возвращает null (заявок нет) или { id, state: 'done' | 'more' | 'failed', code }.
export async function runDeletion({ rpc, removeFiles, removeUser, log = _text => {} }) {
  let job;
  try {
    job = await rpc('claim');
    if (!job) return null;
    if (job.stage === 'prepare') await rpc('prepare', { id: job.id });
    if (job.stage !== 'auth') {
      const files = await rpc('files', { id: job.id });
      if (files.length) {
        for (const bucket of [...new Set(files.map(x => x.bucket))]) {
          const paths = files.filter(x => x.bucket === bucket).map(x => x.path);
          await removeFiles(bucket, paths);
          await rpc('ack', { id: job.id, files: paths.map(path => ({ bucket, path })) });
        }
        const remaining = await rpc('files', { id: job.id });
        if (remaining.length) { await rpc('release', { id: job.id }); return { id: job.id, state: 'more' }; }
      }
      await rpc('purge', { id: job.id });
    }
    const deleted = await removeUser(job.user_id);
    if (!deleted.ok && deleted.status !== 404) { await rpc('refresh_files', { id: job.id }); throw Error('auth_' + (Number(deleted.status) || 'failed')); }
    await rpc('finish', { id: job.id });
    return { id: job.id, state: 'done' };
  } catch (e) {
    const code = codeOf(e);
    log(`заявка ${job?.id || '—'}, шаг ${job?.stage || 'claim'}: ${code}`);
    if (job) try { await rpc('release', { id: job.id, error: code }); } catch (x) { log(`заявка ${job.id}: причину записать не удалось (${codeOf(x)})`); }
    return { id: job?.id || null, state: 'failed', code };
  }
}
