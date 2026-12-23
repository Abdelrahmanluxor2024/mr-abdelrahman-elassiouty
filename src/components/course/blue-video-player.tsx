"use client";

/**
 * Blue Video Player — the platform's professional embedded video player.
 *
 * Playback modes (chosen by `resolveVideoSource`, never guessed):
 *  1. YouTube  — official IFrame Player API, `controls: 0` (YouTube's native
 *     control bar is hidden; all controls are the platform's own). The blue
 *     control bar below the video is synced with the API (play/pause, seek,
 *     volume, speed, fullscreen, progress persistence). Quality is offered
 *     only for levels reported by `getAvailableQualityLevels()` and applied
 *     via `setPlaybackQuality()`; the applied level is always read back from
 *     `getPlaybackQuality()`, never assumed. Branding/links inside the
 *     frame stay YouTube's.
 *  2. Provider iframes (Vimeo, VdoCipher) — plain iframe, no JS API
 *     dependency. The provider's own controls stay genuine; the shell only
 *     adds framing, next/prev and container fullscreen.
 *  3. Custom   — direct files and HLS (hls.js, lazy-imported only for .m3u8).
 *     Full blue overlay controls: seek, volume, speed, PiP, fullscreen,
 *     keyboard shortcuts, auto-hiding chrome, and REAL quality switching
 *     from the manifest's renditions (Auto = adaptive). Single-file sources
 *     honestly report a fixed quality.
 *
 * Design tokens are the platform's own: brand blues (Tailwind `brand-*`),
 * dark navy shell (#071225 / #030914), Cairo/Tajawal, rounded-2xl.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Gauge,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type Hls from "hls.js";
import { resolveVideoSource, type ResolvedVideoSource } from "@/lib/video-url";
import {
  makeVideoProgress,
  parseVideoProgress,
  resumePosition,
  videoProgressKey,
} from "@/lib/video-progress";

/* ------------------------------------------------------------------ */
/* Shared types & helpers                                              */
/* ------------------------------------------------------------------ */

export type BlueVideoPlayerProps = {
  src: string;
  poster?: string;
  /** Watermark text for the secure (non-demo) player, e.g. student name. */
  watermarkText?: string;
  /** Progress is persisted per lesson + media id in localStorage. */
  lessonId: string;
  title?: string;
  /** Demo mode: clearly labelled, no watermark, no "secure" framing. */
  demo?: boolean;
  onNext?: () => void;
  onPrev?: () => void;
  nextLabel?: string;
  prevLabel?: string;
};

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const PREF_QUALITY_KEY = "blue-player:quality"; // "auto" or a height, e.g. "720"
const PREF_SPEED_KEY = "blue-player:speed";
const HIDE_DELAY_MS = 3200;

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const value = Math.floor(seconds);
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = String(value % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${secs}` : `${minutes}:${secs}`;
}

function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* Preferences are optional. */
  }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Progress persistence hook (shared by YouTube + custom players)      */
/* ------------------------------------------------------------------ */

function useVideoProgress(lessonId: string, mediaId: string) {
  const storageKey = videoProgressKey(lessonId, mediaId);
  const [watchedPercent, setWatchedPercent] = useState(0);
  const [videoCompleted, setVideoCompleted] = useState(false);
  const lastSaveRef = useRef(0);

  const readSaved = useCallback(() => {
    try {
      return parseVideoProgress(window.localStorage.getItem(storageKey));
    } catch {
      return null;
    }
  }, [storageKey]);

  const persist = useCallback(
    (position: number, total: number, completed = false) => {
      const saved = makeVideoProgress(position, total, completed);
      setWatchedPercent(saved.percent);
      setVideoCompleted(saved.completed);
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(saved));
      } catch {
        /* Playback remains available when storage is disabled. */
      }
    },
    [storageKey],
  );

  const record = useCallback(
    (position: number, total: number, force = false, completed = false) => {
      setWatchedPercent(makeVideoProgress(position, total, completed).percent);
      if (force || Date.now() - lastSaveRef.current >= 5000) {
        persist(position, total, completed);
        lastSaveRef.current = Date.now();
      }
    },
    [persist],
  );

  return { watchedPercent, videoCompleted, readSaved, persist, record };
}

/* ------------------------------------------------------------------ */
/* Small shared UI pieces                                              */
/* ------------------------------------------------------------------ */

function IconButton({
  label,
  onClick,
  children,
  active = false,
  className = "",
  disabled = false,
}: {
  label: string;
  onClick?: () => void;
  children: React.ReactNode;
  active?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-blue-100 transition hover:bg-blue-400/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 disabled:pointer-events-none disabled:opacity-40 ${active ? "bg-blue-500/25 text-white ring-1 ring-blue-400/50" : ""} ${className}`}
    >
      {children}
    </button>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-[#061126]/45" aria-live="polite">
      <span className="flex items-center gap-3 rounded-full border border-blue-300/20 bg-[#071225]/90 px-4 py-2 text-sm text-blue-100 shadow-lg">
        <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
        {label}
      </span>
    </div>
  );
}

/** Accessible seek slider with buffered bar, fill and a hover/drag tooltip. */
function Scrubber({
  duration,
  currentTime,
  bufferedPct,
  onSeek,
  ariaLabel = "التقدم في الفيديو",
}: {
  duration: number;
  currentTime: number;
  bufferedPct: number;
  onSeek: (seconds: number) => void;
  ariaLabel?: string;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverPct, setHoverPct] = useState<number | null>(null);

  const pct = duration > 0 ? Math.max(0, Math.min(100, (currentTime / duration) * 100)) : 0;
  const showPct = dragging || hoverPct !== null ? hoverPct : pct;

  const pctFromEvent = useCallback((event: React.PointerEvent) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
  }, []);

  const seekToPct = useCallback(
    (value: number) => {
      if (duration > 0) onSeek((value / 100) * duration);
    },
    [duration, onSeek],
  );

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    trackRef.current?.setPointerCapture?.(event.pointerId);
    setDragging(true);
    seekToPct(pctFromEvent(event));
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const value = pctFromEvent(event);
    setHoverPct(value);
    if (dragging) seekToPct(value);
  };
  const onPointerUp = () => setDragging(false);
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    const step = event.shiftKey ? 10 : 5;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      seekToPct(Math.max(0, pct - (step / duration) * 100));
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      seekToPct(Math.min(100, pct + (step / duration) * 100));
    } else if (event.key === "Home") {
      event.preventDefault();
      seekToPct(0);
    } else if (event.key === "End") {
      event.preventDefault();
      seekToPct(100);
    } else if (event.key === "PageDown") {
      event.preventDefault();
      seekToPct(Math.max(0, pct - 10));
    } else if (event.key === "PageUp") {
      event.preventDefault();
      seekToPct(Math.min(100, pct + 10));
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      aria-valuenow={Math.round(currentTime)}
      aria-valuetext={`${formatTime(currentTime)} من ${formatTime(duration)}`}
      aria-disabled={duration <= 0}
      dir="ltr"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => setHoverPct(null)}
      onKeyDown={onKeyDown}
      className="group relative flex h-6 cursor-pointer touch-none items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 rounded-full"
    >
      <div className={`relative h-1.5 w-full overflow-visible rounded-full bg-white/20 transition-[height] duration-150 ${dragging || hoverPct !== null ? "h-2.5" : "group-hover:h-2.5"}`}>
        <div className="absolute inset-y-0 left-0 rounded-full bg-blue-200/40" style={{ width: `${Math.max(0, Math.min(100, bufferedPct))}%` }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-blue-400 to-blue-600" style={{ width: `${pct}%` }} />
        <div
          className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-md ring-2 ring-blue-500 transition-opacity ${dragging || hoverPct !== null || pct > 0 ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
          style={{ left: `${pct}%` }}
        />
      </div>
      {showPct !== null && (dragging || hoverPct !== null) && duration > 0 && (
        <span className="pointer-events-none absolute -top-8 -translate-x-1/2 rounded-lg border border-blue-300/30 bg-[#0a1830] px-2 py-1 text-[11px] font-semibold tabular-nums text-blue-100 shadow-xl" style={{ left: `${showPct}%` }}>
          {formatTime((showPct / 100) * duration)}
        </span>
      )}
    </div>
  );
}

/** Volume slider (native range, LTR-stable). */
function VolumeSlider({ value, onChange, label = "مستوى الصوت" }: { value: number; onChange: (v: number) => void; label?: string }) {
  return (
    <input
      aria-label={label}
      type="range"
      min={0}
      max={100}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
      dir="ltr"
      className="h-1.5 w-14 cursor-pointer accent-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300 sm:w-20"
    />
  );
}

function SettingsRow({
  label,
  active,
  onClick,
  hint,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={active}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-right text-xs text-blue-100 transition hover:bg-blue-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
    >
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[10px] text-blue-100/60">{hint}</span>}
      <span className={`grid h-4 w-4 shrink-0 place-items-center ${active ? "text-blue-300" : "text-transparent"}`}>
        <Check className="h-4 w-4" />
      </span>
    </button>
  );
}

function SettingsSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-1 py-2">
      <p className="px-2 pb-1 text-[11px] font-bold tracking-wide text-blue-300">{title}</p>
      {children}
    </div>
  );
}

function Watermark({ text }: { text: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[5] select-none opacity-50">
      <div className="grid h-full w-full grid-cols-3 grid-rows-3">
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="flex items-center justify-center">
            <span className="-rotate-12 rounded bg-black/20 px-2 py-1 text-[10px] font-semibold text-white/35">{text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function shellClassName() {
  return "relative overflow-hidden rounded-2xl border border-blue-400/20 bg-[#071225] text-white shadow-2xl shadow-blue-950/30 ring-1 ring-white/5";
}

/* ================================================================== */
/* Custom player (direct files + HLS)                                  */
/* ================================================================== */

type CustomSource = Extract<ResolvedVideoSource, { kind: "hls" } | { kind: "file" }>;

function CustomPlayer({
  source,
  poster,
  watermarkText,
  lessonId,
  title,
  demo = false,
  onNext,
  onPrev,
  nextLabel,
  prevLabel,
}: {
  source: CustomSource;
  poster?: string;
  watermarkText?: string;
  lessonId: string;
  title?: string;
  demo?: boolean;
  onNext?: () => void;
  onPrev?: () => void;
  nextLabel?: string;
  prevLabel?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const hideTimerRef = useRef<number | undefined>(undefined);
  const lastVolumeRef = useRef(80);
  const playingRef = useRef(false);
  const manualQualityRef = useRef(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedPct, setBufferedPct] = useState(0);
  const [rate, setRate] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [flash, setFlash] = useState<"play" | "pause" | null>(null);
  const [pipSupported, setPipSupported] = useState(false);
  const [levels, setLevels] = useState<{ index: number; height: number; bitrate: number }[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<"auto" | number>("auto");
  const [activeQuality, setActiveQuality] = useState("—");
  const [qualityToast, setQualityToast] = useState("");
  const [audioTrackOptions, setAudioTrackOptions] = useState<{ index: number; label: string }[]>([]);
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(0);


  const mediaId = useMemo(() => {
    try {
      return new URL(source.src).pathname;
    } catch {
      return source.src;
    }
  }, [source.src]);
  const progress = useVideoProgress(lessonId, mediaId);
  const { watchedPercent, videoCompleted, readSaved, record } = progress;

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  /* ---------- source initialization (file / HLS, lazy hls.js) ---------- */
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;
    setReady(false);
    setError("");
    setLevels([]);
    setActiveQuality("—");
    setSelectedQuality(readPref(PREF_QUALITY_KEY) === "auto" ? "auto" : Number(readPref(PREF_QUALITY_KEY)) || "auto");

    const applySavedSpeed = () => {
      const saved = Number(readPref(PREF_SPEED_KEY));
      if (SPEED_OPTIONS.includes(saved)) {
        video.playbackRate = saved;
        setRate(saved);
      }
    };

    if (source.kind === "hls") {
      const canPlayNative = video.canPlayType("application/vnd.apple.mpegurl") !== "";
      if (canPlayNative) {
        video.src = source.src;
        applySavedSpeed();
        return () => {
          cancelled = true;
        };
      }
      (async () => {
        const { default: Hls } = await import("hls.js");
        if (cancelled || !Hls.isSupported()) {
          if (!cancelled) setError("المتصفح الحالي لا يدعم تشغيل بث HLS.");
          return;
        }
        const hls = new Hls({ capLevelToPlayerSize: true, enableWorker: true });
        hlsRef.current = hls;
        hls.loadSource(source.src);
        hls.attachMedia(video);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (cancelled) return;
          const parsed = hls.levels
            .map((level, index) => ({ index, height: level.height, bitrate: level.bitrate }))
            .filter((level) => level.height > 0)
            .sort((a, b) => b.height - a.height || b.bitrate - a.bitrate);
          // One row per resolution (highest bitrate wins).
          const deduped = parsed.filter((level, i) => i === 0 || level.height !== parsed[i - 1].height);
          setLevels(deduped);
          setAudioTrackOptions(
            hls.audioTracks.map((track, index) => ({
              index,
              label: track.name || track.lang || `مسار صوتي ${index + 1}`,
            })),
          );
          if (hls.audioTracks.length) setSelectedAudioTrack(0);
          // Restore the remembered quality preference when it still exists.
          const saved = readPref(PREF_QUALITY_KEY);
          if (saved && saved !== "auto") {
            const target = deduped.find((level) => String(level.height) === saved);
            if (target) {
              // nextLevel = -1 is hls.js's "auto"; a level index pins quality.
              hls.nextLevel = target.index;
              setSelectedQuality(target.height);
            } else {
              hls.nextLevel = -1;
              setSelectedQuality("auto");
            }
          } else {
            hls.nextLevel = -1;
            setSelectedQuality("auto");
          }
          applySavedSpeed();
        });
        hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
          if (cancelled) return;
          const level = hls.levels[data.level];
          if (level?.height) {
            setActiveQuality(`${level.height}p`);
            if (manualQualityRef.current) {
              manualQualityRef.current = false;
              setQualityToast(`تم تطبيق الجودة ${level.height}p`);
              window.setTimeout(() => setQualityToast(""), 2400);
            }
          }
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (cancelled) return;
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setError("تعذر تشغيل بث الفيديو. تحقق من الاتصال وحاول مرة أخرى.");
          }
        });
      })();
      return () => {
        cancelled = true;
        hlsRef.current?.destroy();
        hlsRef.current = null;
        video.removeAttribute("src");
        video.load();
      };
    }

    // Direct file (mp4 / webm / ogg / signed CDN URL).
    video.src = source.src;
    applySavedSpeed();
    return () => {
      video.removeAttribute("src");
      video.load();
    };
  }, [source, reloadKey]);

  /* ---------- auto-hide chrome ---------- */
  const bumpControls = useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimerRef.current);
    if (playingRef.current) {
      hideTimerRef.current = window.setTimeout(() => setControlsVisible(false), HIDE_DELAY_MS);
    }
  }, []);

  useEffect(() => {
    if (!playing) {
      window.clearTimeout(hideTimerRef.current);
      setControlsVisible(true);
    } else {
      bumpControls();
    }
  }, [playing, bumpControls]);

  useEffect(() => {
    if (controlsRef.current) controlsRef.current.inert = !controlsVisible;
  }, [controlsVisible]);

  useEffect(() => () => window.clearTimeout(hideTimerRef.current), []);

  /* ---------- fullscreen / PiP support ---------- */
  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onChange);
    setPipSupported(typeof document !== "undefined" && "pictureInPictureEnabled" in document && document.pictureInPictureEnabled);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  /* ---------- save position when leaving the page ---------- */
  useEffect(() => {
    const save = () => {
      const video = videoRef.current;
      if (video && video.duration > 0) record(video.currentTime, video.duration, true);
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      save();
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
    };
  }, [record]);

  /* ---------- actions ---------- */
  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void video.play().catch(() => setError("تعذر تشغيل الفيديو. جرّب مرة أخرى."));
      if (!prefersReducedMotion()) {
        setFlash("play");
        window.setTimeout(() => setFlash(null), 420);
      }
    } else {
      video.pause();
      if (!prefersReducedMotion()) {
        setFlash("pause");
        window.setTimeout(() => setFlash(null), 420);
      }
    }
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const next = Math.max(0, Math.min(seconds, video.duration || seconds));
    video.currentTime = next;
    setCurrentTime(next);
  }, []);

  const seekBy = useCallback(
    (delta: number) => {
      const video = videoRef.current;
      if (video) seekTo((video.currentTime || currentTime) + delta);
    },
    [currentTime, seekTo],
  );

  const changeVolume = useCallback((value: number) => {
    const video = videoRef.current;
    const next = Math.max(0, Math.min(100, value));
    setVolume(next);
    if (next > 0) lastVolumeRef.current = next;
    setMuted(next === 0);
    if (video) {
      video.volume = next / 100;
      video.muted = next === 0;
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (muted || video.muted) {
      const restore = lastVolumeRef.current || 80;
      changeVolume(restore);
    } else {
      setMuted(true);
      video.muted = true;
    }
  }, [muted, changeVolume]);

  const changeRate = useCallback((next: number) => {
    const video = videoRef.current;
    if (video) video.playbackRate = next;
    setRate(next);
    writePref(PREF_SPEED_KEY, String(next));
  }, []);

  const changeQuality = useCallback((choice: "auto" | number) => {
    const hls = hlsRef.current;
    setSelectedQuality(choice);
    writePref(PREF_QUALITY_KEY, String(choice));
    if (!hls || !levels.length) return;
    if (choice === "auto") {
      hls.nextLevel = -1;
      setActiveQuality("تلقائي");
    } else {
      const target = levels.find((level) => level.height === choice);
      if (!target) return;
      manualQualityRef.current = true;
      hls.nextLevel = target.index;
    }
  }, [levels]);

  const changeAudioTrack = useCallback((index: number) => {
    const hls = hlsRef.current;
    if (hls) hls.audioTrack = index;
    setSelectedAudioTrack(index);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const target = shellRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (target.requestFullscreen) {
      void target.requestFullscreen();
    } else {
      const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      video?.webkitEnterFullscreen?.();
    }
  }, []);

  const togglePiP = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement) {
      void document.exitPictureInPicture();
    } else if (video.requestPictureInPicture) {
      void video.requestPictureInPicture().catch(() => undefined);
    }
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [role="slider"], [role="menu"]')) return;
    switch (event.key.toLowerCase()) {
      case " ":
      case "k":
        event.preventDefault();
        togglePlay();
        break;
      case "arrowleft":
        event.preventDefault();
        seekBy(event.shiftKey ? -10 : -5);
        break;
      case "arrowright":
        event.preventDefault();
        seekBy(event.shiftKey ? 10 : 5);
        break;
      case "arrowup":
        event.preventDefault();
        changeVolume(volume + 10);
        break;
      case "arrowdown":
        event.preventDefault();
        changeVolume(volume - 10);
        break;
      case "m":
        toggleMute();
        break;
      case "f":
        toggleFullscreen();
        break;
      case "p":
        togglePiP();
        break;
      case "home":
        seekTo(0);
        break;
      case "end":
        seekTo(duration);
        break;
      default:
        if (/^[0-9]$/.test(event.key) && duration > 0) seekTo((Number(event.key) / 10) * duration);
    }
  };

  const volumeIcon = muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : volume < 50 ? <Volume1 className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />;

  return (
    <div
      ref={shellRef}
      tabIndex={0}
      role="region"
      aria-label={title || "مشغل الفيديو"}
      onKeyDown={onKeyDown}
      onPointerMove={bumpControls}
      onPointerDown={bumpControls}
      className={`${shellClassName()} focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50`}
    >
      <div className="relative aspect-video w-full select-none overflow-hidden bg-[#030914]" onDoubleClick={toggleFullscreen}>
        <video
          ref={videoRef}
          poster={poster}
          playsInline
          controls={false}
          controlsList="nodownload noremoteplayback"
          preload="metadata"
          onLoadedMetadata={(event) => {
            const video = event.currentTarget;
            const saved = readSaved();
            const resumeAt = resumePosition(saved);
            setReady(true);
            setDuration(video.duration || 0);
            if (resumeAt > 0 && resumeAt < (video.duration || 0) - 2) {
              video.currentTime = resumeAt;
            }
            setCurrentTime(resumeAt);
            if (saved) record(resumeAt, video.duration || 0);
            if (SPEED_OPTIONS.includes(video.playbackRate)) setRate(video.playbackRate);
          }}
          onPlay={() => {
            setPlaying(true);
            setWaiting(false);
            setReady(true);
          }}
          onPause={(event) => {
            setPlaying(false);
            record(event.currentTarget.currentTime, event.currentTarget.duration || 0, true);
          }}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => setWaiting(false)}
          onCanPlay={() => setWaiting(false)}
          onTimeUpdate={(event) => {
            const video = event.currentTarget;
            setCurrentTime(video.currentTime);
            setDuration(video.duration || 0);
            if (video.buffered.length) setBufferedPct((video.buffered.end(video.buffered.length - 1) / (video.duration || 1)) * 100);
            record(video.currentTime, video.duration || 0);
          }}
          onProgress={(event) => {
            const video = event.currentTarget;
            if (video.buffered.length && video.duration) {
              setBufferedPct((video.buffered.end(video.buffered.length - 1) / video.duration) * 100);
            }
          }}
          onEnded={(event) => {
            const total = event.currentTarget.duration || duration;
            setPlaying(false);
            setCurrentTime(total);
            setBufferedPct(100);
            record(total, total, true, true);
          }}
          onError={() => {
            if (source.kind === "file") setError("تعذر تحميل ملف الفيديو. قد يكون غير متاح أو بصيغة غير مدعومة.");
          }}
          className="h-full w-full bg-[#030914] object-contain"
        />

        {watermarkText && !demo && <Watermark text={watermarkText} />}

        {(!ready || waiting) && !error && (
          <Spinner label={waiting && playing ? "جارٍ التخزين المؤقت…" : "جارٍ تحميل الفيديو"} />
        )}

        {ready && !playing && !error && (
          <button
            type="button"
            aria-label="تشغيل الفيديو"
            onClick={togglePlay}
            className="absolute inset-0 z-10 m-auto grid h-16 w-16 place-items-center self-center rounded-full border border-blue-200/35 bg-blue-600/95 text-white shadow-xl shadow-blue-950/50 transition duration-200 hover:scale-105 hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300/60 motion-safe:animate-pulse-glow sm:h-20 sm:w-20"
          >
            <Play className="ml-1 h-8 w-8 fill-current sm:h-10 sm:w-10" />
          </button>
        )}

        {flash && (
          <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-blue-300/40 bg-[#071225]/80 p-4 text-blue-100 shadow-xl">
            {flash === "play" ? <Play className="h-6 w-6 fill-current" /> : <Pause className="h-6 w-6 fill-current" />}
          </span>
        )}

        {error && (
          <div role="alert" className="absolute inset-0 z-30 grid place-items-center bg-[#050b17]/90 p-6 text-center">
            <div className="max-w-md rounded-2xl border border-blue-300/20 bg-[#0c1a32] px-5 py-4">
              <p className="mb-4 text-sm leading-7 text-blue-100">{error}</p>
              <button
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
                className="inline-flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
              >
                <RotateCcw className="h-4 w-4" /> إعادة المحاولة
              </button>
            </div>
          </div>
        )}

        {qualityToast && (
          <span aria-live="polite" className="pointer-events-none absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-full border border-blue-300/30 bg-[#071225]/90 px-3 py-1.5 text-xs text-blue-100 shadow-lg">
            {qualityToast}
          </span>
        )}

        {/* Top chrome: title + demo badge */}
        <div
          ref={controlsRef}
          className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between transition-opacity duration-300 ${controlsVisible ? "opacity-100" : "opacity-0"}`}
        >
          <div className={`flex items-start justify-between gap-3 bg-gradient-to-b from-[#030914]/85 to-transparent px-4 pb-8 pt-3 ${controlsVisible ? "pointer-events-auto" : "pointer-events-none"}`}>
            {title ? (
              <p className="max-w-[70%] truncate text-sm font-bold text-white drop-shadow">{title}</p>
            ) : (
              <span />
            )}
            {demo ? (
              <span className="shrink-0 rounded-full border border-blue-300/30 bg-blue-950/80 px-3 py-1 text-[11px] font-bold text-blue-200">وضع التجربة — فيديو تجريبي</span>
            ) : (
              <span className="shrink-0 rounded-full border border-blue-300/20 bg-[#071225]/70 px-2.5 py-1 text-[11px] tabular-nums text-blue-100/80">
                {videoCompleted ? "اكتملت المشاهدة" : `المشاهدة ${watchedPercent}%`}
              </span>
            )}
          </div>

          <div className={`bg-gradient-to-t from-[#030914]/90 via-[#071225]/70 to-transparent px-3 pb-3 pt-10 ${controlsVisible ? "pointer-events-auto" : "pointer-events-none"}`}>
            <Scrubber duration={duration} currentTime={currentTime} bufferedPct={bufferedPct} onSeek={seekTo} />
            <div dir="ltr" className="mt-1 flex flex-wrap items-center gap-1 text-xs text-blue-50">
              <IconButton label={playing ? "إيقاف مؤقت" : "تشغيل"} onClick={togglePlay}>
                {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
              </IconButton>
              <IconButton label={muted ? "تشغيل الصوت" : "كتم الصوت"} onClick={toggleMute}>
                {volumeIcon}
              </IconButton>
              <div dir="ltr" className="hidden items-center sm:flex">
                <VolumeSlider value={muted ? 0 : volume} onChange={changeVolume} />
              </div>
              <span dir="ltr" className="min-w-[86px] text-[11px] tabular-nums text-blue-100/85">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
              {onPrev && (
                <IconButton label={prevLabel ?? "الفيديو السابق"} onClick={onPrev}>
                  <SkipBack className="h-5 w-5" />
                </IconButton>
              )}
              {onNext && (
                <IconButton label={nextLabel ?? "الفيديو التالي"} onClick={onNext}>
                  <SkipForward className="h-5 w-5" />
                </IconButton>
              )}
              <span className="min-w-0 flex-1" />
              {pipSupported && (
                <IconButton label="صورة داخل صورة" onClick={togglePiP}>
                  <PictureInPicture2 className="h-5 w-5" />
                </IconButton>
              )}
              <div className="relative">
                <IconButton label="الإعدادات" onClick={() => setSettingsOpen((open) => !open)} active={settingsOpen}>
                  <Settings2 className="h-5 w-5" />
                </IconButton>
                {(rate !== 1 || selectedQuality !== "auto") && (
                  <span className="absolute -left-1 -top-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white ring-1 ring-[#071225]">
                    {selectedQuality !== "auto" ? `${selectedQuality}p` : `${rate}x`}
                  </span>
                )}
                {settingsOpen && (
                  <>
                    <button type="button" aria-hidden tabIndex={-1} onClick={() => setSettingsOpen(false)} className="fixed inset-0 z-30 cursor-default bg-transparent" />
                    <div role="menu" aria-label="إعدادات المشغل" className="absolute bottom-12 right-0 z-40 max-h-[70vh] w-72 overflow-y-auto rounded-2xl border border-blue-300/20 bg-[#0a1830] p-1.5 shadow-2xl shadow-blue-950/60">
                      <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
                        <p className="text-xs font-bold text-white">إعدادات المشغل</p>
                        <button type="button" aria-label="إغلاق الإعدادات" onClick={() => setSettingsOpen(false)} className="grid h-6 w-6 place-items-center rounded-full text-blue-200 transition hover:bg-blue-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <SettingsSection title="الجودة">
                        {source.kind === "hls" && levels.length ? (
                          <>
                            <SettingsRow label="تلقائي" hint={activeQuality} active={selectedQuality === "auto"} onClick={() => changeQuality("auto")} />
                            {levels.map((level) => (
                              <SettingsRow
                                key={level.height}
                                label={`${level.height}p`}
                                hint={`${Math.round(level.bitrate / 1000)} ك.ب/ث`}
                                active={selectedQuality === level.height}
                                onClick={() => changeQuality(level.height)}
                              />
                            ))}
                          </>
                        ) : source.kind === "hls" ? (
                          <p className="px-2 py-1.5 text-xs leading-6 text-blue-100/70">جارٍ قراءة جودات البث المتاحة…</p>
                        ) : (
                          <p className="px-2 py-1.5 text-xs leading-6 text-blue-100/70">مصدر واحد بجودة ثابتة — لا توجد جودات بديلة لهذا الملف.</p>
                        )}
                      </SettingsSection>
                      <SettingsSection title="سرعة التشغيل">
                        {SPEED_OPTIONS.map((speed) => (
                          <SettingsRow key={speed} label={speed === 1 ? "عادي (1x)" : `${speed}x`} active={rate === speed} onClick={() => changeRate(speed)} />
                        ))}
                      </SettingsSection>
                      {audioTrackOptions.length > 1 && (
                        <SettingsSection title="المسار الصوتي">
                          {audioTrackOptions.map((track) => (
                            <SettingsRow key={track.index} label={track.label} active={selectedAudioTrack === track.index} onClick={() => changeAudioTrack(track.index)} />
                          ))}
                        </SettingsSection>
                      )}
                    </div>
                  </>
                )}
              </div>
              <IconButton label={isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة"} onClick={toggleFullscreen}>
                {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
              </IconButton>
            </div>
          </div>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {flash === "play" ? "تم التشغيل" : flash === "pause" ? "تم الإيقاف المؤقت" : ""}
      </p>
    </div>
  );
}

/* ================================================================== */
/* YouTube player (official IFrame API, native controls stay genuine)   */
/* ================================================================== */

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  getVolume(): number;
  isMuted(): boolean;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getAvailablePlaybackRates(): number[];
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  getAvailableQualityLevels(): string[];
  getPlaybackQuality(): string;
  setPlaybackQuality(quality: string): void;
  destroy(): void;
};

/** Human labels for YouTube's IFrame API quality codes. */
const YOUTUBE_QUALITY_LABELS: Record<string, string> = {
  tiny: "144p",
  small: "240p",
  medium: "360p",
  large: "480p",
  hd720: "720p",
  hd1080: "1080p",
  hd1440: "1440p",
  hd2160: "2160p",
  ultra: "4K",
  default: "تلقائي",
  auto: "تلقائي",
};
function youtubeQualityLabel(quality: string): string {
  return YOUTUBE_QUALITY_LABELS[quality] || quality;
}
type YTApi = { Player: new (element: HTMLElement, options: Record<string, unknown>) => YTPlayer };
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTApi> | undefined;
function loadYouTubeApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise<YTApi>((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      let settled = false;
      const finish = (api?: YTApi) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        if (api) resolve(api);
        else reject(new Error("تعذر تحميل مشغل الفيديو"));
      };
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (window.YT?.Player) finish(window.YT);
      };
      const timeout = window.setTimeout(() => finish(window.YT), 12000);
      let script = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("error", () => finish(), { once: true });
    }).catch((error) => {
      ytApiPromise = undefined;
      throw error;
    });
  }
  return ytApiPromise!;
}

/**
 * Quality calibration popup (YouTube only).
 *
 * Plays a short, legitimate test clip (Big Buck Bunny, first 30 seconds)
 * so the viewer can pick a quality on a video that actually reports its
 * levels, then applies the choice to the main player via "تم" (Done).
 * The choice is remembered for subsequent videos.
 */
function QualityCalibrationPopup({ onDone, onClose }: { onDone: (quality: "auto" | string) => void; onClose: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [levels, setLevels] = useState<string[]>([]);
  const [selected, setSelected] = useState<"auto" | string>("auto");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!hostRef.current) return;
    let alive = true;
    loadYouTubeApi()
      .then((YT) => {
        if (!alive || !hostRef.current) return;
        const player = new YT.Player(hostRef.current, {
          width: "100%",
          height: "100%",
          videoId: "aqz-KE-bpKQ",
          playerVars: {
            autoplay: 0,
            controls: 0,
            enablejsapi: 1,
            playsinline: 1,
            start: 0,
            end: 30,
            rel: 0,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: (event: { target: YTPlayer }) => {
              if (!alive) return;
              setReady(true);
              setLevels(event.target.getAvailableQualityLevels?.() || []);
              setDuration(event.target.getDuration() || 0);
            },
            onStateChange: (event: { target: YTPlayer }) => {
              if (!alive) return;
              setLevels(event.target.getAvailableQualityLevels?.() || []);
              setDuration(event.target.getDuration() || 0);
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || !ready) return;
      setCurrentTime(player.getCurrentTime?.() || 0);
      setDuration(player.getDuration?.() || 0);
      setLevels(player.getAvailableQualityLevels?.() || []);
    }, 500);
    return () => window.clearInterval(timer);
  }, [ready]);

  return (
    <div
      className="absolute inset-0 z-50 grid place-items-center bg-[#030914]/85 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="معايرة الجودة"
      onClick={onClose}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-blue-400/30 bg-[#071225] text-white shadow-2xl shadow-blue-950/60" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-blue-300/10 px-4 py-3">
          <p className="text-sm font-bold">معايرة الجودة</p>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="grid h-7 w-7 place-items-center rounded-full text-blue-200 transition hover:bg-blue-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="relative aspect-video w-full select-none bg-black" onContextMenu={(event) => event.preventDefault()}>
          <div ref={hostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0" aria-label="فيديو معايرة الجودة" />
          {!ready && <Spinner label="جارٍ تحميل فيديو المعايرة…" />}
        </div>
        <div className="space-y-1 px-3 py-3">
          <div dir="ltr" className="flex items-center gap-2 text-xs text-blue-100">
            <span className="tabular-nums">{formatTime(currentTime)} / {formatTime(duration)}</span>
            <span className="flex-1" />
            <span>1×</span>
          </div>
          <p className="px-1 pt-1 text-[11px] font-bold text-blue-300">اختر الجودة</p>
          <SettingsRow label="تلقائي" active={selected === "auto"} onClick={() => setSelected("auto")} />
          {levels
            .filter((quality) => quality !== "default" && quality !== "auto")
            .map((quality) => (
              <SettingsRow key={quality} label={youtubeQualityLabel(quality)} active={selected === quality} onClick={() => setSelected(quality)} />
            ))}
          {levels.length === 0 && (
            <p className="px-2 py-1 text-xs leading-6 text-blue-100/70">جارٍ قراءة الجودات المتاحة — شغّل الفيديو التجريبي لحظة وستظهر القائمة.</p>
          )}
        </div>
        <div className="border-t border-blue-300/10 px-4 py-3">
          <button
            type="button"
            onClick={() => onDone(selected)}
            className="w-full rounded-full bg-blue-600 py-2.5 text-sm font-bold text-white transition hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
          >
            تم
          </button>
        </div>
      </div>
    </div>
  );
}

function YouTubePlayer({
  id,
  poster,
  watermarkText,
  lessonId,
  title,
  demo = false,
  onNext,
  onPrev,
  nextLabel,
  prevLabel,
}: {
  id: string;
  poster?: string;
  watermarkText?: string;
  lessonId: string;
  title?: string;
  demo?: boolean;
  onNext?: () => void;
  onPrev?: () => void;
  nextLabel?: string;
  prevLabel?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rates, setRates] = useState<number[]>([1]);
  const [rate, setRate] = useState(1);
  const [qualityLevels, setQualityLevels] = useState<string[]>([]);
  const [currentQuality, setCurrentQuality] = useState("auto");
  const [selectedQuality, setSelectedQuality] = useState<"auto" | string>("auto");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const lastVolumeRef = useRef(80);
  // YouTube's setPlaybackQuality is best-effort and often ignored until the
  // level is buffered, so remember the request and re-apply it from the poll.
  const pendingQualityRef = useRef<"auto" | string>("auto");
  const lastQualityRetryRef = useRef(0);

  const { watchedPercent, videoCompleted, readSaved, record } = useVideoProgress(lessonId, id);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!hostRef.current) return;
    let alive = true;
    loadYouTubeApi()
      .then((YT) => {
        if (!alive || !hostRef.current) return;
        const player = new YT.Player(hostRef.current, {
          width: "100%",
          height: "100%",
          videoId: id,
          playerVars: {
            autoplay: 0,
            // Hide YouTube's native control bar — only the platform's
            // blue controls below the video may be used.
            controls: 0,
            disablekb: 0,
            fs: 1,
            rel: 0,
            playsinline: 1,
            iv_load_policy: 3,
            origin: window.location.origin,
          },
          events: {
            onReady: (event: { target: YTPlayer }) => {
              if (!alive) return;
              setReady(true);
              const total = event.target.getDuration() || 0;
              const saved = readSaved();
              const resumeAt = resumePosition(saved);
              if (resumeAt > 0) event.target.seekTo(resumeAt, true);
              setCurrentTime(resumeAt);
              setDuration(total);
              const available = event.target.getAvailablePlaybackRates?.() || [1];
              setRates(available.length ? available : [1]);
              const savedSpeed = Number(readPref(PREF_SPEED_KEY));
              if (SPEED_OPTIONS.includes(savedSpeed) && available.includes(savedSpeed)) {
                event.target.setPlaybackRate(savedSpeed);
                setRate(savedSpeed);
              }
              // Only genuinely available quality levels are offered.
              setQualityLevels(event.target.getAvailableQualityLevels?.() || []);
              setCurrentQuality(event.target.getPlaybackQuality?.() || "auto");
              // Restore the remembered quality once its level is available.
              const savedQuality = readPref("blue-player:yt-quality");
              if (savedQuality && savedQuality !== "auto") {
                const levels = event.target.getAvailableQualityLevels?.() || [];
                if (levels.includes(savedQuality)) {
                  pendingQualityRef.current = savedQuality;
                  setSelectedQuality(savedQuality);
                  event.target.setPlaybackQuality(savedQuality);
                }
              }
            },
            onStateChange: (event: { data: number; target: YTPlayer }) => {
              if (!alive) return;
              setPlaying(event.data === 1);
              setWaiting(event.data === 3);
              if (event.data === 1 || event.data === 2 || event.data === 0) setReady(true);
              const total = event.target.getDuration() || 0;
              const now = event.target.getCurrentTime() || 0;
              setDuration(total);
              setCurrentTime(now);
              if (event.data === 0) {
                setCurrentTime(total);
                record(total, total, true, true);
              } else if (event.data === 2) {
                record(now, total, true);
              }
              const available = event.target.getAvailablePlaybackRates?.() || [1];
              setRates(available.length ? available : [1]);
              setQualityLevels(event.target.getAvailableQualityLevels?.() || []);
              setCurrentQuality(event.target.getPlaybackQuality?.() || "auto");
            },
            onPlaybackQualityChange: (event: { target: YTPlayer }) => {
              if (!alive) return;
              // Reflect what YouTube actually applied (it may ignore requests).
              setCurrentQuality(event.target.getPlaybackQuality?.() || "auto");
            },
            onError: (event: { data?: number }) => {
              if (!alive) return;
              setReady(true);
              setError(
                event.data === 101 || event.data === 150
                  ? "مالك الفيديو لا يسمح بتشغيله داخل المواقع الأخرى. جرّب فيديو مختلفًا أو تواصل مع المعلم."
                  : "الفيديو غير متاح للتشغيل حاليًا.",
              );
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => alive && setError("تعذر تحميل مشغل YouTube. تحقق من الاتصال وحاول مرة أخرى."));
    return () => {
      alive = false;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [id, readSaved, record]);

  /* Poll progress (the API has no timeupdate event). */
  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!ready || !player) return;
      const now = player.getCurrentTime?.() || 0;
      const total = player.getDuration?.() || 0;
      setCurrentTime(now);
      setDuration(total);
      setCurrentQuality(player.getPlaybackQuality?.() || "auto");
      // Levels appear as the video buffers — keep the menu up to date.
      setQualityLevels(player.getAvailableQualityLevels?.() || []);
      // Re-apply a manually chosen quality YouTube ignored (throttled).
      const pending = pendingQualityRef.current;
      if (pending !== "auto" && Date.now() - lastQualityRetryRef.current > 2000) {
        lastQualityRetryRef.current = Date.now();
        player.setPlaybackQuality(pending);
      }
      if (total > 0 && player.getPlayerState?.() === 1) record(now, total);
    }, 500);
    return () => window.clearInterval(timer);
  }, [ready, record]);

  useEffect(() => {
    const save = () => {
      const player = playerRef.current;
      if (player) record(player.getCurrentTime?.() || 0, player.getDuration?.() || 0, true);
    };
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", save);
    return () => {
      save();
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", save);
    };
  }, [record]);

  const togglePlay = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (player.getPlayerState() === 1) player.pauseVideo();
    else player.playVideo();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const player = playerRef.current;
    if (!player) return;
    player.seekTo(Math.max(0, seconds), true);
    setCurrentTime(seconds);
  }, []);

  const toggleMute = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (muted) {
      player.unMute();
      player.setVolume(lastVolumeRef.current);
      setVolume(lastVolumeRef.current);
      setMuted(false);
    } else {
      lastVolumeRef.current = player.getVolume?.() || volume;
      player.mute();
      setMuted(true);
    }
  }, [muted, volume]);

  const changeVolume = useCallback(
    (value: number) => {
      const player = playerRef.current;
      const next = Math.max(0, Math.min(100, value));
      setVolume(next);
      if (next > 0) lastVolumeRef.current = next;
      setMuted(next === 0);
      if (!player) return;
      if (next === 0) player.mute();
      else {
        player.unMute();
        player.setVolume(next);
      }
    },
    [],
  );

  const changeRate = useCallback((next: number) => {
    playerRef.current?.setPlaybackRate(next);
    setRate(next);
    writePref(PREF_SPEED_KEY, String(next));
  }, []);

  const changeQuality = useCallback((choice: "auto" | string) => {
    setSelectedQuality(choice);
    pendingQualityRef.current = choice;
    writePref("blue-player:yt-quality", choice);
    // 'default' is YouTube's adaptive mode; specific codes request that level.
    // The poll re-applies it until onPlaybackQualityChange reports success.
    playerRef.current?.setPlaybackQuality(choice === "auto" ? "default" : choice);
  }, []);

  const refreshQualityLevels = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    setQualityLevels(player.getAvailableQualityLevels?.() || []);
    setCurrentQuality(player.getPlaybackQuality?.() || "auto");
  }, []);

  const toggleFullscreen = useCallback(() => {
    const target = shellRef.current;
    if (!target) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (target.requestFullscreen) void target.requestFullscreen();
  }, []);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, select, [role="slider"], [role="menu"]')) return;
    switch (event.key.toLowerCase()) {
      case " ":
      case "k":
        event.preventDefault();
        togglePlay();
        break;
      case "arrowleft":
        event.preventDefault();
        seekTo(currentTime - (event.shiftKey ? 10 : 5));
        break;
      case "arrowright":
        event.preventDefault();
        seekTo(currentTime + (event.shiftKey ? 10 : 5));
        break;
      case "arrowup":
        event.preventDefault();
        changeVolume(volume + 10);
        break;
      case "arrowdown":
        event.preventDefault();
        changeVolume(volume - 10);
        break;
      case "m":
        toggleMute();
        break;
      case "f":
        toggleFullscreen();
        break;
      case "home":
        seekTo(0);
        break;
      case "end":
        seekTo(duration);
        break;
      default:
        if (/^[0-9]$/.test(event.key) && duration > 0) seekTo((Number(event.key) / 10) * duration);
    }
  };

  const volumeIcon = muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : volume < 50 ? <Volume1 className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />;
  const progressPct = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div
      ref={shellRef}
      tabIndex={0}
      role="region"
      aria-label={title || "مشغل فيديو YouTube"}
      onKeyDown={onKeyDown}
      className={`${shellClassName()} focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50`}
    >
      <div
        className={isFullscreen ? "absolute inset-0 select-none bg-[#030914]" : "relative aspect-video w-full select-none bg-[#030914]"}
        onContextMenu={(event) => event.preventDefault()}
        onDragStart={(event) => event.preventDefault()}
      >
        <div ref={hostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0" aria-label="مشغل فيديو YouTube" />
        {/* Transparent shields over the top and bottom of the video: they
            swallow clicks/right-clicks so YouTube's title overlay, end-screen
            cards and residual UI never receive them. The middle band stays
            interactive (play/pause, synced via the API). */}
        <div aria-hidden className="absolute inset-x-0 top-0 z-10 h-[18%] cursor-default" onContextMenu={(event) => event.preventDefault()} onDragStart={(event) => event.preventDefault()} />
        <div aria-hidden className="absolute inset-x-0 bottom-0 z-10 h-[30%] cursor-default" onContextMenu={(event) => event.preventDefault()} onDragStart={(event) => event.preventDefault()} />
        {!ready && !error && (
          <Spinner label="جارٍ تحميل مشغل YouTube…" />
        )}
        {watermarkText && !demo && <Watermark text={watermarkText} />}
        {waiting && ready && (
          <span aria-hidden className="pointer-events-none absolute bottom-4 left-4 z-10 flex items-center gap-2 rounded-full bg-[#071225]/85 px-3 py-1.5 text-xs text-blue-100">
            <Loader2 className="h-4 w-4 animate-spin text-blue-400" /> جارٍ التخزين المؤقت…
          </span>
        )}
        {error && (
          <div role="alert" className="absolute inset-0 z-30 grid place-items-center bg-[#050b17]/90 p-6 text-center">
            <p className="max-w-md rounded-2xl border border-blue-300/20 bg-[#0c1a32] px-5 py-4 text-sm leading-7 text-blue-100">{error}</p>
          </div>
        )}
        {demo && (
          <span className="pointer-events-none absolute right-4 top-4 z-10 rounded-full border border-blue-300/30 bg-blue-950/80 px-3 py-1 text-[11px] font-bold text-blue-200">
            وضع التجربة — فيديو YouTube
          </span>
        )}
      </div>

      {/* In fullscreen the bar overlays the video (full player with timeline);
          otherwise it sits below it as before. */}
      <div
        className={
          isFullscreen
            ? "absolute inset-x-0 bottom-0 z-20 space-y-1 bg-gradient-to-t from-[#030914]/90 via-[#071225]/70 to-transparent px-3 pb-3 pt-10"
            : "space-y-1 border-t border-blue-300/10 bg-gradient-to-b from-[#0b1930] to-[#071225] px-3 pb-2 pt-2 sm:px-4"
        }
      >
        {error && !ready && <p className="px-2 py-1 text-xs leading-6 text-amber-200" role="alert">{error}</p>}
        <Scrubber duration={duration} currentTime={currentTime} bufferedPct={progressPct} onSeek={seekTo} />
        <div dir="ltr" className="flex flex-wrap items-center gap-1 text-xs text-blue-50">
          <IconButton label={playing ? "إيقاف مؤقت" : "تشغيل"} onClick={togglePlay}>
            {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current" />}
          </IconButton>
          <IconButton label={muted ? "تشغيل الصوت" : "كتم الصوت"} onClick={toggleMute}>
            {volumeIcon}
          </IconButton>
          <div dir="ltr" className="hidden items-center sm:flex">
            <VolumeSlider value={muted ? 0 : volume} onChange={changeVolume} />
          </div>
          <span dir="ltr" className="min-w-[86px] text-[11px] tabular-nums text-blue-100/85">
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
          <span className="rounded-full border border-blue-300/10 bg-blue-400/5 px-2 py-1 text-[10px] text-blue-100/80" aria-live="polite">
            {videoCompleted ? "اكتملت المشاهدة" : `المشاهدة ${watchedPercent}%`}
          </span>
          {onPrev && (
            <IconButton label={prevLabel ?? "الفيديو السابق"} onClick={onPrev}>
              <SkipBack className="h-5 w-5" />
            </IconButton>
          )}
          {onNext && (
            <IconButton label={nextLabel ?? "الفيديو التالي"} onClick={onNext}>
              <SkipForward className="h-5 w-5" />
            </IconButton>
          )}
          <span className="min-w-0 flex-1" />
          <div className="relative">
            <IconButton
              label="الإعدادات"
              onClick={() => {
                setSettingsOpen((open) => {
                  if (!open) refreshQualityLevels();
                  return !open;
                });
              }}
              active={settingsOpen}
            >
              <Settings2 className="h-5 w-5" />
            </IconButton>
            {(rate !== 1 || selectedQuality !== "auto") && (
              <span className="absolute -left-1 -top-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold leading-none text-white ring-1 ring-[#071225]">
                {selectedQuality !== "auto" ? youtubeQualityLabel(selectedQuality) : `${rate}x`}
              </span>
            )}
            {settingsOpen && (
              <>
                <button type="button" aria-hidden tabIndex={-1} onClick={() => setSettingsOpen(false)} className="fixed inset-0 z-30 cursor-default bg-transparent" />
                <div role="menu" aria-label="إعدادات المشغل" className="absolute bottom-12 right-0 z-40 max-h-[70vh] w-72 overflow-y-auto rounded-2xl border border-blue-300/20 bg-[#0a1830] p-1.5 shadow-2xl shadow-blue-950/60">
                  <div className="flex items-center justify-between px-2 pb-1 pt-1.5">
                    <p className="text-xs font-bold text-white">إعدادات المشغل</p>
                    <button type="button" aria-label="إغلاق الإعدادات" onClick={() => setSettingsOpen(false)} className="grid h-6 w-6 place-items-center rounded-full text-blue-200 transition hover:bg-blue-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <SettingsSection title="الجودة">
                    <SettingsRow
                      label="تلقائي"
                      hint={currentQuality !== "auto" && currentQuality !== "default" ? `الحالية: ${youtubeQualityLabel(currentQuality)}` : undefined}
                      active={selectedQuality === "auto"}
                      onClick={() => changeQuality("auto")}
                    />
                    {qualityLevels
                      .filter((quality) => quality !== "default" && quality !== "auto")
                      .map((quality) => (
                        <SettingsRow
                          key={quality}
                          label={youtubeQualityLabel(quality)}
                          hint={currentQuality === quality ? "الحالية" : undefined}
                          active={selectedQuality === quality}
                          onClick={() => changeQuality(quality)}
                        />
                      ))}
                    <p className="px-2 pb-1 pt-1 text-[11px] leading-5 text-blue-100/60">
                      الجودات المعروضة هي المتاحة فعليًا لهذا الفيديو من YouTube، ويُطبَّق الاختيار حسب توفرها.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        setCalibrationOpen(true);
                      }}
                      className="mx-1 mb-1 flex w-full items-center gap-2 rounded-lg border border-blue-400/30 bg-blue-500/15 px-3 py-2 text-xs font-bold text-blue-100 transition hover:bg-blue-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
                    >
                      <Gauge className="h-4 w-4" /> معايرة الجودة
                    </button>
                  </SettingsSection>
                  <SettingsSection title="سرعة التشغيل">
                    {rates.map((speed) => (
                      <SettingsRow key={speed} label={speed === 1 ? "عادي (1x)" : `${speed}x`} active={rate === speed} onClick={() => changeRate(speed)} />
                    ))}
                  </SettingsSection>
                </div>
              </>
            )}
          </div>
          <IconButton label={isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة"} onClick={toggleFullscreen}>
            {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
          </IconButton>
        </div>
      </div>
      {calibrationOpen && (
        <QualityCalibrationPopup
          onDone={(quality) => {
            changeQuality(quality);
            setCalibrationOpen(false);
          }}
          onClose={() => setCalibrationOpen(false)}
        />
      )}
    </div>
  );
}

/* ================================================================== */
/* Vimeo player (provider iframe, genuine controls)                   */
/* ================================================================== */

function ProviderIframePlayer({
  embedUrl,
  title,
  demo = false,
  onNext,
  onPrev,
  nextLabel,
  prevLabel,
}: {
  embedUrl: string;
  title?: string;
  demo?: boolean;
  onNext?: () => void;
  onPrev?: () => void;
  nextLabel?: string;
  prevLabel?: string;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setIsFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else if (shellRef.current?.requestFullscreen) void shellRef.current.requestFullscreen();
  };

  return (
    <div ref={shellRef} className={shellClassName()}>
      <div className="relative aspect-video w-full bg-[#030914]">
        <iframe
          src={embedUrl}
          title={title || "فيديو مضمّن"}
          allow="autoplay; fullscreen; picture-in-picture; clipboard-write; encrypted-media; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          className="absolute inset-0 h-full w-full border-0"
        />
        {demo && (
          <span className="pointer-events-none absolute right-4 top-4 z-10 rounded-full border border-blue-300/30 bg-blue-950/80 px-3 py-1 text-[11px] font-bold text-blue-200">
            وضع التجربة — فيديو مضمّن
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-blue-300/10 bg-gradient-to-b from-[#0b1930] to-[#071225] px-4 py-2.5 text-xs text-blue-100/75">
        <p className="flex-1 leading-6">مشغّل المزوّد المضمّن — الجودة والصورة داخل صورة من إعدادات المزوّد داخل الفيديو.</p>
        {onPrev && (
          <IconButton label={prevLabel ?? "الفيديو السابق"} onClick={onPrev}>
            <SkipBack className="h-5 w-5 -scale-x-100" />
          </IconButton>
        )}
        {onNext && (
          <IconButton label={nextLabel ?? "الفيديو التالي"} onClick={onNext}>
            <SkipForward className="h-5 w-5 -scale-x-100" />
          </IconButton>
        )}
        <IconButton label={isFullscreen ? "الخروج من ملء الشاشة" : "ملء الشاشة"} onClick={toggleFullscreen}>
          {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        </IconButton>
      </div>
    </div>
  );
}

/* ================================================================== */
/* Public entry point                                                  */
/* ================================================================== */

export function BlueVideoPlayer(props: BlueVideoPlayerProps) {
  const { src, poster, watermarkText, lessonId, title, demo = false, onNext, onPrev, nextLabel, prevLabel } = props;
  const source = useMemo(() => resolveVideoSource(src), [src]);

  if (source.kind === "invalid") {
    return (
      <div role="alert" className="rounded-2xl border border-amber-500/30 bg-amber-50 p-6 text-center text-sm leading-7 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-200">
        رابط الفيديو غير صالح. تواصل مع المعلم لتحديثه.
      </div>
    );
  }

  if (source.kind === "youtube") {
    return (
      <YouTubePlayer
        id={source.id}
        poster={poster}
        watermarkText={watermarkText}
        lessonId={lessonId}
        title={title}
        demo={demo}
        onNext={onNext}
        onPrev={onPrev}
        nextLabel={nextLabel}
        prevLabel={prevLabel}
      />
    );
  }

  if (source.kind === "vimeo" || source.kind === "iframe") {
    return (
      <ProviderIframePlayer
        embedUrl={source.embedUrl}
        title={title}
        demo={demo}
        onNext={onNext}
        onPrev={onPrev}
        nextLabel={nextLabel}
        prevLabel={prevLabel}
      />
    );
  }

  return (
    <CustomPlayer
      source={source}
      poster={poster}
      watermarkText={watermarkText}
      lessonId={lessonId}
      title={title}
      demo={demo}
      onNext={onNext}
      onPrev={onPrev}
      nextLabel={nextLabel}
      prevLabel={prevLabel}
    />
  );
}

/** Legacy name kept so older imports keep working. */
export { BlueVideoPlayer as SecureVideoPlayer };
