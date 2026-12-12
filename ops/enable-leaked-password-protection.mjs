// Run privately with SUPABASE_ACCESS_TOKEN in the environment; never put that token in client config.
const project = process.env.GIMI_PROJECT_REF || 'vpgzqrwjttyasympoxjm';
const token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) throw Error('Set SUPABASE_ACCESS_TOKEN in your private terminal. Requires Supabase Pro or higher.');
if (!/^[a-z]{20}$/.test(project)) throw Error('Invalid project ref');
const url = `https://api.supabase.com/v1/projects/${project}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
async function settings(method, body) {
  const response = await fetch(url, { method, headers, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw Error(`Auth settings ${method}: HTTP ${response.status}. Check project access and plan; no credentials printed.`);
  return response.json();
}
await settings('PATCH', { password_hibp_enabled: true });
const result = await settings('GET');
if (result.password_hibp_enabled !== true) throw Error('Leaked password protection did not become active');
console.log('Leaked password protection: enabled and verified');
