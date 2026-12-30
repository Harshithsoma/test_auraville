const unsafeCharacters = /[\u0000-\u0020\u007f\\]/;
const imageExtension = /\.(?:jpe?g|png|webp|avif|gif|svg)$/i;
const localBase = "https://local.invalid";

function localPath(value: string): URL | undefined {
  if (!value.startsWith("/") || value.startsWith("//") || unsafeCharacters.test(value)) return;
  const url = new URL(value, localBase);
  if (url.origin === localBase) return url;
}

function httpsUrl(value: string): URL | undefined {
  if (!/^https:\/\//i.test(value) || unsafeCharacters.test(value)) return;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.includes(".") &&
        !url.hostname.replace(/\.$/, "").endsWith(".localhost") && !url.hostname.endsWith(".local") &&
        !/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname)) return url;
  } catch {
    return;
  }
}

function isContentImageUrl(value: string): boolean {
  if (value.length > 2048) return false;
  const local = localPath(value);
  if (local) return imageExtension.test(local.pathname);
  const url = httpsUrl(value);
  return Boolean(url && (url.hostname === "images.unsplash.com" ||
    (url.hostname === "res.cloudinary.com" && /^\/[a-z0-9_-]+\/image\/upload\/.+/i.test(url.pathname))));
}

function isContentLinkUrl(value: string): boolean {
  return value.length <= 2048 && Boolean(localPath(value) || httpsUrl(value));
}

export = { isContentImageUrl, isContentLinkUrl };
