const imageRedirectPaths = new Set([
  "/api/doctors/photo",
  "/api/services/image",
  "/api/banners/image",
]);

const optimizedBlobFolders = ["doctors", "locations", "services", "banners"];

// Martyniuk's 1024×1536 WebP is already 130 KiB. Match this upload only so
// replacement photos still get responsive sizes and the normal quality setting.
const martyniukPortraitPath =
  "/doctors/doctor-4b66d6f0-6b4e-416c-9905-cb6feae3750d/9f2a8eb9-bf9f-4d51-9b31-cc6fc51d27f8.webp";

function trustedBlobUrl(src: string): URL | null {
  // Check the authority before URL normalization removes an explicit :443.
  if (!/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com(?:[/?#]|$)/i.test(src)) return null;
  try {
    const url = new URL(src);
    return url.protocol === "https:" && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

// Client-safe: avoid the server-only storage SDK when resolving public media.
export function resolveImageSource(src: string): string {
  const path = src.split(/[?#]/, 1)[0];
  if (!imageRedirectPaths.has(path)) return src;

  const queryIndex = src.indexOf("?");
  const fragmentIndex = src.indexOf("#");
  if (queryIndex === -1 || (fragmentIndex !== -1 && queryIndex > fragmentIndex)) return src;
  const query = src.slice(queryIndex + 1).split("#", 1)[0];
  const key = new URLSearchParams(query).get("key")?.trim();
  return key ? trustedBlobUrl(key)?.href ?? src : src;
}

export function canOptimizeImage(src: string): boolean {
  const resolved = resolveImageSource(src);
  // Pochtar's 933×1400 WebP is already 32 KiB. Keep its detail even on small cards.
  if (resolved === "/doctors/pochtar-kateryna.webp") return false;

  if (resolved.startsWith("/") && !resolved.startsWith("//")) {
    try {
      const url = new URL(resolved, "https://local.invalid");
      const path = decodeURIComponent(url.pathname);
      // Current media API endpoints only redirect; unresolved wrappers have no image body.
      return url.origin === "https://local.invalid" && path !== "/api" && !path.startsWith("/api/");
    } catch {
      return false;
    }
  }

  const url = trustedBlobUrl(resolved);
  if (url?.pathname === martyniukPortraitPath) return false;
  // Mirror next.config.ts remotePatterns without broadening the optimizer allowlist.
  return Boolean(url && !url.search && optimizedBlobFolders.some((folder) => url.pathname.startsWith(`/${folder}/`)));
}
