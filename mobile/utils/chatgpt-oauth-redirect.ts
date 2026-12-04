/**
 * Client-side allowlist mirroring chatgpt-mcp OAuth redirect policy.
 * Never redirect OAuth callbacks to arbitrary URLs from the query string.
 */

function chatgptOAuthPathAllowed(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/connector_platform_oauth_redirect') return true;
  if (path === '/connector/oauth/callback') return true;
  if (path.startsWith('/connector/oauth/')) return true;
  if (/^\/aip\/[^/]+\/oauth\/callback$/.test(path)) return true;
  if (path.startsWith('/oauth/') && path !== '/oauth') return true;
  return false;
}

export function isChatgptOAuthRedirectAllowed(uri: string): boolean {
  const trimmed = (uri || '').trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (host === 'chatgpt.com' || host === 'chat.openai.com') {
      return chatgptOAuthPathAllowed(url.pathname);
    }
  } catch {
    return false;
  }
  return false;
}
