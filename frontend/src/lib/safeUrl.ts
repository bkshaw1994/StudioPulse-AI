const ALLOWED_OAUTH_HOSTS = new Set([
  "accounts.google.com",
  "www.facebook.com",
  "facebook.com",
  "www.instagram.com",
  "api.instagram.com",
]);

/** Ensures an external link or media URL uses a safe http/https scheme rather than javascript:/data:. */
export function safeHttpUrl(raw?: string | null): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** Validates an external OAuth authorize redirect URL strictly against known HTTPS identity providers. */
export function safeOauthAuthorizeUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    if (!ALLOWED_OAUTH_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
