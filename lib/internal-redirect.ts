const base = "https://navigation.invalid";

export function isValidRedirect(path: string | null): path is string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || /[\u0000-\u0020\u007f\\]/.test(path)) return false;
  try {
    const url = new URL(path, base);
    // Avoid leaving credentials or review capabilities in redirect destinations.
    return url.origin === base && !/^\/auth(?:\/|$)/i.test(url.pathname) &&
      !["token", "accessToken", "refreshToken", "guestCheckoutToken"].some(key => url.searchParams.has(key));
  } catch {
    return false;
  }
}
