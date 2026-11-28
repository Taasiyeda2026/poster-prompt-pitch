// Proposed Dashboard adapter. Dashboard supplies its existing verifiedSession helper
// and its own allowlist. This module never reads credentials from the URL or storage.
export async function handoffPosterSession({ supabase, verifiedSession, posterOrigin, allowedPaths,
  win = window }) {
  const url = new URL(win.location.href);
  const origin = url.searchParams.get('origin');
  const state = url.searchParams.get('state');
  const path = url.searchParams.get('return');

  function validOpener() {
    if (!win.opener || win.opener.closed || origin !== posterOrigin ||
      !/^[0-9a-f]{64}$/.test(state ?? '') || !allowedPaths.has(path)) return false;
    if (origin !== win.location.origin) return true;
    try {
      return win.opener.location.pathname === path;
    } catch {
      return false;
    }
  }
  if (!validOpener()) return 'invalid_request';

  const session = await verifiedSession(supabase);
  if (!session) return 'login_required';
  const { data: auth, error: authError } = await supabase.auth.getUser(session.access_token);
  const { data, error } = await supabase.rpc('get_current_app_user');
  const account = Array.isArray(data) ? (data.length === 1 ? data[0] : null) : data;
  if (error || authError || !auth?.user?.id || account?.is_active !== true ||
      String(account.auth_user_id) !== String(auth.user.id)) return 'denied';
  if (!validOpener()) return 'invalid_request';
  win.opener.postMessage({
    type: 'central-poster:session',
    state,
    access_token: session.access_token,
  }, posterOrigin);
  return 'sent';
}
