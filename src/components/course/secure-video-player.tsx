"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, Volume2, VolumeX, Gauge, Captions } from "lucide-react";
import { getVideoSource } from "@/lib/video-url";
import { makeVideoProgress, parseVideoProgress, resumePosition, videoProgressKey } from "@/lib/video-progress";
import { Button } from "@/components/ui/button";

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  getVolume(): number;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getAvailablePlaybackRates(): number[];
  getPlaybackRate(): number;
  setPlaybackRate(rate: number): void;
  destroy(): void;
};
type YTApi = { Player: new (element: HTMLElement, options: Record<string, unknown>) => YTPlayer };
declare global { interface Window { YT?: YTApi; onYouTubeIframeAPIReady?: () => void } }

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
        if (api) resolve(api); else reject(new Error("تعذر تحميل مشغل الفيديو"));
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
    }).catch((error) => { ytApiPromise = undefined; throw error; });
  }
  return ytApiPromise!;
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const value = Math.floor(seconds);
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

type Props = { src: string; poster?: string; watermarkText: string; lessonId: string; embed?: boolean };

/** Blue lesson player. YouTube's own controls remain enabled so quality,
 * captions and any provider-supported settings stay genuine and accessible. */
export function SecureVideoPlayer({ src, poster, watermarkText, lessonId }: Props) {
  const source = getVideoSource(src);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playerShellRef = useRef<HTMLDivElement | null>(null);
  const youtubeHostRef = useRef<HTMLDivElement | null>(null);
  const youtubePlayerRef = useRef<YTPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(80);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rates, setRates] = useState<number[]>([1]);
  const [rate, setRate] = useState(1);
  const [rateMenu, setRateMenu] = useState(false);
  const [ready, setReady] = useState(false);
  const [playerError, setPlayerError] = useState("");
  const [watchedPercent, setWatchedPercent] = useState(0);
  const [videoCompleted, setVideoCompleted] = useState(false);
  const lastProgressSaveRef = useRef(0);
  const videoId = source.embed ? new URL(source.src).pathname.split("/").pop() : null;
  const storageKey = videoProgressKey(lessonId, videoId || source.src);

  const readSavedProgress = useCallback(() => {
    try { return parseVideoProgress(window.localStorage.getItem(storageKey)); }
    catch { return null; }
  }, [storageKey]);
  const persistProgress = useCallback((position: number, total: number, completed = false) => {
    const saved = makeVideoProgress(position, total, completed);
    setWatchedPercent(saved.percent);
    setVideoCompleted(saved.completed);
    try { window.localStorage.setItem(storageKey, JSON.stringify(saved)); }
    catch { /* Playback remains available when browser storage is disabled. */ }
  }, [storageKey]);
  const recordProgress = useCallback((position: number, total: number, forceSave = false, completed = false) => {
    const percent = makeVideoProgress(position, total, completed).percent;
    setWatchedPercent(percent);
    if (forceSave || Date.now() - lastProgressSaveRef.current >= 5000) {
      persistProgress(position, total, completed);
      lastProgressSaveRef.current = Date.now();
    }
  }, [persistProgress]);
  const persistCurrentPosition = useCallback(() => {
    const player = youtubePlayerRef.current;
    const video = videoRef.current;
    const position = videoId ? player?.getCurrentTime?.() || 0 : video?.currentTime || 0;
    const total = videoId ? player?.getDuration?.() || duration : video?.duration || duration;
    if (total > 0) recordProgress(position, total, true, videoCompleted);
  }, [duration, videoCompleted, videoId, recordProgress]);

  useEffect(() => {
    const saveOnHide = () => { if (document.visibilityState === "hidden") persistCurrentPosition(); };
    window.addEventListener("pagehide", persistCurrentPosition);
    document.addEventListener("visibilitychange", saveOnHide);
    return () => {
      persistCurrentPosition();
      window.removeEventListener("pagehide", persistCurrentPosition);
      document.removeEventListener("visibilitychange", saveOnHide);
    };
  }, [persistCurrentPosition]);

  useEffect(() => {
    const saved = readSavedProgress();
    setWatchedPercent(saved?.percent ?? 0);
    setVideoCompleted(saved?.completed ?? false);
    setCurrentTime(resumePosition(saved));
  }, [readSavedProgress]);

  useEffect(() => {
    if (!videoId || !youtubeHostRef.current) return;
    let alive = true;
    loadYouTubeApi().then((YT) => {
      if (!alive || !youtubeHostRef.current) return;
      const player = new YT.Player(youtubeHostRef.current, {
        width: "100%", height: "100%", videoId,
        playerVars: {
          autoplay: 0, controls: 1, disablekb: 0, fs: 1,
          rel: 0, playsinline: 1, iv_load_policy: 3,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: { target: YTPlayer }) => {
            if (!alive) return;
            setReady(true);
            const total = event.target.getDuration() || 0;
            const saved = readSavedProgress();
            const resumeAt = resumePosition(saved);
            if (resumeAt > 0) event.target.seekTo(resumeAt, true);
            setCurrentTime(resumeAt);
            setProgress(total ? (resumeAt / total) * 100 : saved?.percent ?? 0);
            setWatchedPercent(saved?.percent ?? 0);
            setVideoCompleted(saved?.completed ?? false);
            setDuration(total);
            const available = event.target.getAvailablePlaybackRates?.() || [1];
            setRates(available.length ? available : [1]);
          },
          onStateChange: (event: { data: number; target: YTPlayer }) => {
            if (!alive) return;
            setPlaying(event.data === 1);
            if (event.data === 1 || event.data === 2 || event.data === 0) setReady(true);
            const total = event.target.getDuration() || 0;
            const now = event.target.getCurrentTime() || 0;
            setDuration(total);
            if (event.data === 0) {
              setCurrentTime(total);
              setProgress(100);
              recordProgress(total, total, true, true);
            } else if (event.data === 2) {
              recordProgress(now, total, true);
            }
            const available = event.target.getAvailablePlaybackRates?.() || [1];
            setRates(available.length ? available : [1]);
          },
          onPlaybackQualityChange: () => { /* YouTube owns quality selection and application. */ },
          onError: (event: { data?: number }) => {
            if (!alive) return;
            setReady(true);
            setPlayerError(event.data === 101 || event.data === 150
              ? "مالك الفيديو لا يسمح بتشغيله داخل المواقع الأخرى. جرّب فيديو مختلفًا أو تواصل مع المعلم."
              : "الفيديو غير متاح للتشغيل حاليًا.");
          },
        },
      });
      youtubePlayerRef.current = player;
    }).catch(() => alive && setPlayerError("تعذر تحميل مشغل YouTube. تحقق من الاتصال وحاول مرة أخرى."));
    return () => {
      alive = false;
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
    };
  }, [videoId, readSavedProgress, recordProgress]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = youtubePlayerRef.current;
      const video = videoRef.current;
      if (!ready) return;
      const now = videoId ? player?.getCurrentTime?.() || 0 : video?.currentTime || 0;
      const total = videoId ? player?.getDuration?.() || duration : video?.duration || duration;
      const isPlaying = videoId ? player?.getPlayerState?.() === 1 : !!video && !video.paused;
      setCurrentTime(now);
      setDuration(total);
      setProgress(total ? (now / total) * 100 : 0);
      if (total > 0 && isPlaying) recordProgress(now, total);
    }, 500);
    return () => window.clearInterval(timer);
  }, [duration, ready, videoId, recordProgress]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const block = (event: Event) => event.preventDefault();
    video.addEventListener("contextmenu", block);
    video.addEventListener("dragstart", block);
    return () => { video.removeEventListener("contextmenu", block); video.removeEventListener("dragstart", block); };
  }, []);

  const toggle = useCallback(() => {
    if (videoId) {
      const player = youtubePlayerRef.current;
      if (!player) return;
      if (player.getPlayerState() === 1) player.pauseVideo(); else player.playVideo();
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play(); else video.pause();
  }, [videoId]);

  if (!source.src) return <div className="rounded-2xl border border-amber-500/30 p-6 text-center text-amber-700 dark:text-amber-300">رابط الفيديو غير صالح. تواصل مع المعلم لتحديثه.</div>;

  const seek = (value: number) => {
    const next = Math.max(0, Math.min(100, value));
    if (videoId) youtubePlayerRef.current?.seekTo((duration * next) / 100, true);
    else if (videoRef.current?.duration) videoRef.current.currentTime = (videoRef.current.duration * next) / 100;
    const nextTime = (duration * next) / 100;
    recordProgress(nextTime, duration, true);
    setProgress(next);
  };
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoId) {
      if (next) youtubePlayerRef.current?.mute();
      else youtubePlayerRef.current?.unMute();
    } else if (videoRef.current) videoRef.current.muted = next;
  };
  const changeVolume = (value: number) => {
    const next = Math.max(0, Math.min(100, value));
    setVolume(next);
    setMuted(next === 0);
    if (videoId) {
      const player = youtubePlayerRef.current;
      if (next === 0) player?.mute(); else { player?.unMute(); player?.setVolume(next); }
    } else if (videoRef.current) { videoRef.current.volume = next / 100; videoRef.current.muted = next === 0; }
  };
  const changeRate = (next: number) => {
    setRate(next);
    if (videoId) youtubePlayerRef.current?.setPlaybackRate(next);
    else if (videoRef.current) videoRef.current.playbackRate = next;
    setRateMenu(false);
  };
  const enterFullscreen = () => {
    const target = playerShellRef.current;
    if (target?.requestFullscreen) void target.requestFullscreen();
    else {
      const iframe = youtubeHostRef.current?.querySelector("iframe");
      if (iframe?.requestFullscreen) void iframe.requestFullscreen();
      else {
        const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
        video?.webkitEnterFullscreen?.();
      }
    }
  };

  return (
    <div ref={playerShellRef} className="lesson-video-player-shell relative overflow-hidden rounded-2xl border border-blue-400/20 bg-[#071225] text-white shadow-2xl shadow-blue-950/30 ring-1 ring-white/5">
      <div className="lesson-video-player-screen relative aspect-video w-full bg-[#030914]">
        {videoId ? (
          <div ref={youtubeHostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0" aria-label="مشغل فيديو YouTube" />
        ) : (
          <video ref={videoRef} src={source.src} poster={poster} playsInline controls={false} controlsList="nodownload noremoteplayback" disablePictureInPicture onPlay={() => { setPlaying(true); setReady(true); }} onPause={(event) => { const v = event.currentTarget; setPlaying(false); recordProgress(v.currentTime, v.duration || 0, true); }} onLoadedMetadata={(event) => { const v = event.currentTarget; const saved = readSavedProgress(); const resumeAt = resumePosition(saved); setReady(true); setDuration(v.duration || 0); if (resumeAt > 0 && resumeAt < v.duration - 2) v.currentTime = resumeAt; setCurrentTime(resumeAt); setProgress(v.duration ? (resumeAt / v.duration) * 100 : 0); setWatchedPercent(saved?.percent ?? 0); setVideoCompleted(saved?.completed ?? false); }} onTimeUpdate={(event) => { const v = event.currentTarget; setCurrentTime(v.currentTime); setDuration(v.duration || 0); setProgress(v.duration ? (v.currentTime / v.duration) * 100 : 0); recordProgress(v.currentTime, v.duration || 0); }} onEnded={(event) => { const total = event.currentTarget.duration || duration; setPlaying(false); setCurrentTime(total); setProgress(100); recordProgress(total, total, true, true); }} onError={() => setPlayerError("تعذر تحميل ملف الفيديو. قد يكون غير متاح أو بصيغة غير مدعومة.")} className="h-full w-full bg-[#030914] object-contain" />
        )}
        {!videoId && !ready && !playerError && <div className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-[#061126]/45" aria-live="polite"><span className="flex items-center gap-3 rounded-full border border-blue-300/20 bg-[#071225]/90 px-4 py-2 text-sm text-blue-100 shadow-lg"><span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-300/30 border-t-blue-400" /> جارٍ تحميل الفيديو</span></div>}
        {!videoId && playerError && <div role="alert" className="absolute inset-0 z-30 grid place-items-center bg-[#050b17]/90 p-6 text-center text-sm leading-7 text-white"><span className="max-w-md rounded-2xl border border-blue-300/20 bg-[#0c1a32] px-5 py-4">{playerError}</span></div>}
        {!videoId && <div aria-hidden className="pointer-events-none absolute inset-0 z-[5] select-none opacity-50">
          <div className="grid h-full w-full grid-cols-3 grid-rows-3">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="flex items-center justify-center"><span className="-rotate-12 rounded bg-black/20 px-2 py-1 text-[10px] font-semibold text-white/35">{watermarkText}</span></div>)}</div>
        </div>}
        {!videoId && !playing && !playerError && ready && <button aria-label="تشغيل الفيديو" onClick={toggle} className="absolute inset-0 z-10 m-auto grid h-16 w-16 place-items-center self-center rounded-full border border-blue-200/35 bg-blue-600/95 text-white shadow-xl shadow-blue-950/50 transition duration-200 hover:scale-105 hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-300/60"><Play className="ml-1 h-7 w-7 fill-current" /></button>}
      </div>
      <div className="lesson-video-player-controls space-y-1 border-t border-blue-300/10 bg-gradient-to-b from-[#0b1930] to-[#071225] px-3 pb-2 pt-2 sm:px-4">
        {videoId && !ready && !playerError && <p className="px-2 py-1 text-xs text-blue-100/75" aria-live="polite">جارٍ تحميل مشغل YouTube…</p>}
        {videoId && playerError && <p className="px-2 py-1 text-xs leading-6 text-amber-200" role="alert">{playerError}</p>}
        <input aria-label="التقدم في الفيديو" type="range" min="0" max="100" step="0.1" value={progress} onChange={(e) => seek(Number(e.target.value))} className="h-2 w-full cursor-pointer accent-blue-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300" />
        <div className="flex flex-wrap items-center gap-1 text-xs text-blue-50 sm:gap-2">
          <Button aria-label={playing ? "إيقاف مؤقت" : "تشغيل"} size="icon" variant="ghost" onClick={toggle} className="h-9 w-9 shrink-0 rounded-full text-blue-100 hover:bg-blue-400/15 hover:text-white">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button>
          <Button aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"} size="icon" variant="ghost" onClick={toggleMute} className="h-9 w-9 shrink-0 rounded-full text-blue-100 hover:bg-blue-400/15 hover:text-white">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</Button>
          <input aria-label="مستوى الصوت" type="range" min="0" max="100" value={muted ? 0 : volume} onChange={(e) => changeVolume(Number(e.target.value))} className="w-14 cursor-pointer accent-blue-400 sm:w-16" />
          <span dir="ltr" className="min-w-[78px] text-[11px] tabular-nums text-blue-100/80">{formatTime(currentTime)} / {formatTime(duration)}</span>
          <span className="rounded-full border border-blue-300/10 bg-blue-400/5 px-2 py-1 text-[10px] text-blue-100/80" aria-live="polite">{videoCompleted ? "اكتملت المشاهدة ✓" : `المشاهدة ${watchedPercent}%`}</span>
          <span className="min-w-0 flex-1" />
          <div className="relative">
            <Button aria-label="سرعة التشغيل" aria-expanded={rateMenu} size="sm" variant="ghost" onClick={() => setRateMenu((open) => !open)} className="h-9 gap-1 rounded-lg px-2 text-blue-100 hover:bg-blue-400/15"><Gauge className="h-4 w-4" /><span>{rate}x</span></Button>
            {rateMenu && <div className="absolute bottom-10 right-0 z-40 min-w-24 rounded-xl border border-blue-300/20 bg-[#0a1830] p-1 shadow-2xl" role="menu" aria-label="سرعة التشغيل">{rates.map((item) => <button key={item} role="menuitemradio" aria-checked={rate === item} onClick={() => changeRate(item)} className="block w-full rounded-lg px-3 py-2 text-right text-xs hover:bg-blue-400/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">{item === 1 ? "عادي" : `${item}x`}</button>)}</div>}
          </div>
          {videoId && <span className="hidden items-center gap-1 rounded-lg border border-blue-300/10 px-2 py-1.5 text-[10px] text-blue-100/60 md:flex" title="الجودة والترجمة متاحتان من إعدادات YouTube داخل الفيديو"><Captions className="h-3.5 w-3.5" /> الجودة والترجمة من ⚙</span>}
          <Button aria-label="ملء الشاشة" size="icon" variant="ghost" onClick={enterFullscreen} className="h-9 w-9 shrink-0 rounded-full text-blue-100 hover:bg-blue-400/15 hover:text-white"><Maximize2 className="h-4 w-4" /></Button>
        </div>
      </div>
    </div>
  );
}
