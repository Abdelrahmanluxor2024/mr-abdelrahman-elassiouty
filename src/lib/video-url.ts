/**
 * Video source resolution for the Blue Video Player.
 *
 * Teachers paste plain links (YouTube watch/shorts, Vimeo, direct files,
 * HLS playlists) and, in older seed data, raw <iframe> markup. This module
 * normalizes all of them into a discriminated union so the player can pick
 * the right playback technology instead of guessing from the URL extension.
 *
 * Security: only https: URLs are accepted. YouTube embeds use the privacy
 * -enhanced youtube-nocookie host. Vimeo embeds keep their own player, whose
 * quality/captions controls stay genuine and provider-controlled.
 */

export type VideoSourceKind = "youtube" | "vimeo" | "iframe" | "hls" | "file" | "invalid";

export type ResolvedVideoSource =
  | { kind: "youtube"; id: string; embedUrl: string }
  | { kind: "vimeo"; id: string; embedUrl: string }
  | { kind: "iframe"; embedUrl: string }
  | { kind: "hls"; src: string }
  | { kind: "file"; src: string; mime: string }
  | { kind: "invalid"; src: ""; reason: string };

const YOUTUBE_HOSTS = new Set(["youtu.be", "youtube.com", "m.youtube.com", "youtube-nocookie.com"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "player.vimeo.com"]);
const DIRECT_FILE_MIME: Record<string, string> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  ogg: "video/ogg",
  oga: "video/ogg",
  mov: "video/quicktime",
};

/** Pull the src out of a stored `<iframe ... src="...">` string. */
function extractIframeSrc(raw: string): string | null {
  const match = raw.match(/<iframe[^>]+?\bsrc\s*=\s*["']([^"']+)["']/i);
  return match?.[1]?.trim() || null;
}

function youtubeId(url: URL): string | null {
  const id =
    url.hostname === "youtu.be"
      ? url.pathname.split("/")[1]
      : url.searchParams.get("v") ||
        url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

function vimeoId(url: URL): string | null {
  const match = url.pathname.match(/^\/(?:video\/)?(\d+)/);
  return match?.[1] || null;
}

export function resolveVideoSource(rawInput: string): ResolvedVideoSource {
  const raw = typeof rawInput === "string" ? rawInput.trim() : "";
  if (!raw) return { kind: "invalid", src: "", reason: "empty" };

  // Legacy rows store full iframe markup instead of a plain URL.
  if (raw.startsWith("<")) {
    const extracted = extractIframeSrc(raw);
    if (!extracted) return { kind: "invalid", src: "", reason: "bad-iframe" };
    return resolveVideoSource(extracted);
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { kind: "invalid", src: "", reason: "malformed" };
  }
  if (url.protocol !== "https:") return { kind: "invalid", src: "", reason: "protocol" };

  const host = url.hostname.replace(/^www\./, "");

  if (YOUTUBE_HOSTS.has(host)) {
    const id = youtubeId(url);
    if (!id) return { kind: "invalid", src: "", reason: "bad-youtube-id" };
    // rel=0 limits post-playback suggestions to the same channel.
    // controls=1 keeps YouTube's native control bar: since Oct 2019 the
    // IFrame API's quality functions are no-ops, so the native settings
    // gear is the only way to change quality. The player adds shields
    // over the title overlay and the area above that bar to block stray
    // clicks, while the gear stays reachable.
    return {
      kind: "youtube",
      id,
      embedUrl:
        `https://www.youtube-nocookie.com/embed/${id}` +
        `?controls=1&enablejsapi=1&rel=0&playsinline=1&fs=1&iv_load_policy=3`,
    };
  }

  if (VIMEO_HOSTS.has(host)) {
    const id = vimeoId(url);
    if (!id) return { kind: "invalid", src: "", reason: "bad-vimeo-id" };
    return {
      kind: "vimeo",
      id,
      embedUrl:
        `https://player.vimeo.com/video/${id}` +
        `?title=0&byline=0&portrait=0&badge=0&autopause=0&playsinline=1`,
    };
  }

  // VdoCipher (and similar provider players) only work as an embedded iframe;
  // the provider keeps its own controls, quality and captions.
  if (host === "player.vdocipher.com" || host === "vdocipher.com") {
    return { kind: "iframe", embedUrl: url.toString() };
  }

  const path = url.pathname.toLowerCase();
  if (path.endsWith(".m3u8")) return { kind: "hls", src: url.toString() };

  const extension = path.split(".").pop() || "";
  if (DIRECT_FILE_MIME[extension]) {
    return { kind: "file", src: url.toString(), mime: DIRECT_FILE_MIME[extension] };
  }

  // Signed / tokenized CDN URLs (Bunny, VdoCipher, Supabase, Vercel Blob…)
  // have no usable extension but play as HTML5 video in the browser.
  return { kind: "file", src: url.toString(), mime: "" };
}

/**
 * Backwards-compatible helper kept for existing callers and tests.
 * `embed` is true only when a provider iframe must be used (YouTube/Vimeo).
 */
export function getVideoSource(src: string): { src: string; embed: boolean } {
  const resolved = resolveVideoSource(src);
  switch (resolved.kind) {
    case "youtube":
    case "vimeo":
    case "iframe":
      return { src: resolved.embedUrl, embed: true };
    case "hls":
    case "file":
      return { src: resolved.src, embed: false };
    default:
      return { src: "", embed: false };
  }
}
