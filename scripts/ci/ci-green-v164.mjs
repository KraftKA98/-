// ГИММИ 164 (аудит, п. 081): есть ли у коммита зелёный «CI v151». На входе — ответ GitHub API (список запусков), аргумент — коммит.
// Печатает true или false. Пустой, чужой или повреждённый ответ — false: без подтверждения не публикуем.
export const green = (body, sha) => {
  try {
    const runs = JSON.parse(body).workflow_runs || [];
    return !!sha && runs.some(r => r.head_sha === sha && r.head_branch === 'main' && r.status === 'completed' && r.conclusion === 'success');
  } catch {
    return false;
  }
};

if (process.argv[1]?.endsWith('ci-green-v164.mjs')) {
  let body = '';
  process.stdin.on('data', d => (body += d)).on('end', () => console.log(green(body, process.argv[2])));
}
