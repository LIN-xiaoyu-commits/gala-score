/** Base URL the audience QR code should open. */
export function appBaseUrl(publicUrl: string | null): string {
  if (publicUrl) return publicUrl.endsWith('/') ? publicUrl : `${publicUrl}/`;
  const base = import.meta.env.BASE_URL || '/';
  return new URL(base, window.location.origin).href;
}

export function isLocalAddress(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.endsWith('.local')
    );
  } catch {
    return false;
  }
}
