// The caller JWT must first have been verified by Auth /user. Decoding alone never authenticates it.
export function verifiedSessionId(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(part + '='.repeat((4 - part.length % 4) % 4)));
    return typeof claims.session_id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(claims.session_id) ? claims.session_id : null;
  } catch { return null; }
}
export async function statusToken(intent) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gimi-delete-status-v133:' + intent));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}
