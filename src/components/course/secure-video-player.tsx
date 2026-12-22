"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Pause, Play, Volume2, VolumeX, Settings2 } from "lucide-react";
import { getVideoSource } from "@/lib/video-url";
import { Button } from "@/components/ui/button";

type YTPlayer = {
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  mute(): void;
  unMute(): void;
  setVolume(volume: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getAvailableQualityLevels(): string[];
  setPlaybackQuality(quality: string): void;
  destroy(): void;
};
type YTApi = { Player: new (element: HTMLElement, options: Record<string, unknown>) => YTPlayer };
declare global { interface Window { YT?: YTApi; onYouTubeIframeAPIReady?: () => void } }

let ytApiPromise: Promise<YTApi> | undefined;
function loadYouTubeApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (window.YT) resolve(window.YT);
        else reject(new Error("تعذر تحميل مشغل الفيديو"));
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.onerror = () => reject(new Error("تعذر الاتصال بمشغل الفيديو"));
        document.head.appendChild(script);
      }
      window.setTimeout(() => window.YT?.Player && resolve(window.YT), 10000);
    });
  }
  return ytApiPromise;
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const value = Math.floor(seconds);
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

type Props = { src: string; poster?: string; watermarkText: string; embed?: boolean };

/** Branded, lightweight lesson player. For YouTube, playback is embedded with
 * provider chrome disabled and our own controls. Quality selection is best-effort
 * because YouTube may ignore quality requests and can change its available levels. */
export function SecureVideoPlayer({ src, poster, watermarkText }: Props) {
  const source = getVideoSource(src);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const youtubeHostRef = useRef<HTMLDivElement | null>(null);
  const youtubePlayerRef = useRef<YTPlayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [qualities, setQualities] = useState<string[]>([]);
  const [qualityMenu, setQualityMenu] = useState(false);
  const [quality, setQuality] = useState("default");
  const [playerError, setPlayerError] = useState("");
  const videoId = source.embed ? new URL(source.src).pathname.split("/").pop() : null;

  useEffect(() => {
    if (!videoId || !youtubeHostRef.current) return;
    let alive = true;
    loadYouTubeApi().then((YT) => {
      if (!alive || !youtubeHostRef.current) return;
      const player = new YT.Player(youtubeHostRef.current, {
        width: "100%",
        height: "100%",
        videoId,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: { target: YTPlayer }) => {
            if (!alive) return;
            setDuration(event.target.getDuration() || 0);
            setQualities(event.target.getAvailableQualityLevels() || []);
          },
          onStateChange: (event: { data: number; target: YTPlayer }) => {
            if (!alive) return;
            setPlaying(event.data === 1);
            setDuration(event.target.getDuration() || 0);
            setQualities(event.target.getAvailableQualityLevels() || []);
          },
          onError: () => alive && setPlayerError("الفيديو غير متاح للتشغيل المضمّن حاليًا."),
        },
      });
      youtubePlayerRef.current = player;
    }).catch(() => alive && setPlayerError("تعذر تحميل الفيديو. تحقق من الاتصال وحاول مرة أخرى."));
    return () => {
      alive = false;
      youtubePlayerRef.current?.destroy();
      youtubePlayerRef.current = null;
    };
  }, [videoId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const player = youtubePlayerRef.current;
      if (!player) return;
      const now = player.getCurrentTime?.() || 0;
      const total = player.getDuration?.() || duration;
      setCurrentTime(now);
      setDuration(total);
      setProgress(total ? (now / total) * 100 : 0);
    }, 500);
    return () => window.clearInterval(timer);
  }, [duration]);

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

  if (!source.src) return <div className="rounded-2xl border border-amber-500/30 p-6 text-center text-amber-300">رابط الفيديو غير صالح. تواصل مع المعلم لتحديثه.</div>;

  const seek = (value: number) => {
    const next = Math.max(0, Math.min(100, value));
    if (videoId) youtubePlayerRef.current?.seekTo((duration * next) / 100, true);
    else if (videoRef.current) videoRef.current.currentTime = (videoRef.current.duration * next) / 100;
    setProgress(next);
  };
  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (videoId) next ? youtubePlayerRef.current?.mute() : youtubePlayerRef.current?.unMute();
    else if (videoRef.current) videoRef.current.muted = next;
  };
  const chooseQuality = (value: string) => {
    setQuality(value);
    if (value !== "default") youtubePlayerRef.current?.setPlaybackQuality(value);
    setQualityMenu(false);
  };

  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#05060a] text-white shadow-2xl ring-1 ring-white/10">
      <div className="relative aspect-video w-full bg-black">
        {videoId ? (
          <div ref={youtubeHostRef} className="absolute inset-0 [&_iframe]:h-full [&_iframe]:w-full [&_iframe]:border-0" aria-label="مشغل الدرس" />
        ) : (
          <video ref={videoRef} src={source.src} poster={poster} playsInline controls={false} controlsList="nodownload noplaybackrate noremoteplayback" disablePictureInPicture onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(event) => { const v = event.currentTarget; setCurrentTime(v.currentTime); setDuration(v.duration || 0); setProgress(v.duration ? (v.currentTime / v.duration) * 100 : 0); }} className="h-full w-full bg-black object-contain" />
        )}
        {playerError && <div className="absolute inset-0 z-20 grid place-items-center bg-black/80 p-6 text-center text-sm text-white">{playerError}</div>}
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 select-none opacity-60">
          <div className="grid h-full w-full grid-cols-3 grid-rows-3">{Array.from({ length: 9 }).map((_, i) => <div key={i} className="flex items-center justify-center"><span className="-rotate-12 rounded bg-black/20 px-2 py-1 text-[10px] font-semibold text-white/35">{watermarkText}</span></div>)}</div>
        </div>
        {!playing && !playerError && <button aria-label="تشغيل الفيديو" onClick={toggle} className="absolute inset-0 z-20 m-auto grid h-16 w-16 place-items-center self-center rounded-full bg-violet-600/95 text-white shadow-xl transition hover:scale-105 hover:bg-violet-500"><Play className="ml-1 h-7 w-7 fill-current" /></button>}
      </div>
      <div className="space-y-1 bg-gradient-to-t from-black to-[#11131a] px-3 pb-2 pt-2">
        <input aria-label="التقدم في الفيديو" type="range" min="0" max="100" step="0.1" value={progress} onChange={(e) => seek(Number(e.target.value))} className="h-1.5 w-full cursor-pointer accent-violet-500" />
        <div className="flex items-center gap-2 text-xs text-white/90">
          <Button aria-label={playing ? "إيقاف مؤقت" : "تشغيل"} size="icon" variant="ghost" onClick={toggle} className="h-8 w-8 text-white hover:bg-white/10">{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}</Button>
          <Button aria-label={muted ? "تشغيل الصوت" : "كتم الصوت"} size="icon" variant="ghost" onClick={toggleMute} className="h-8 w-8 text-white hover:bg-white/10">{muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}</Button>
          <span dir="ltr" className="min-w-[82px] tabular-nums">{formatTime(currentTime)} / {formatTime(duration)}</span>
          <span className="flex-1" />
          {videoId && <div className="relative">
            <Button aria-label="إعدادات الجودة" size="sm" variant="ghost" onClick={() => setQualityMenu((open) => !open)} className="h-8 gap-1 text-white hover:bg-white/10"><Settings2 className="h-4 w-4" /><span>الجودة{quality !== "default" ? ` · ${quality}` : ""}</span></Button>
            {qualityMenu && <div className="absolute bottom-10 right-0 z-40 min-w-36 rounded-xl border border-white/10 bg-[#171923] p-1 shadow-2xl">
              <button onClick={() => chooseQuality("default")} className="block w-full rounded-lg px-3 py-2 text-right text-xs hover:bg-white/10">تلقائي</button>
              {qualities.map((item) => <button key={item} onClick={() => chooseQuality(item)} className="block w-full rounded-lg px-3 py-2 text-right text-xs hover:bg-white/10">{item.replace("hd", "HD ").replace("highres", "أعلى جودة")}</button>)}
              <p className="px-3 py-1 text-[10px] text-white/45">قد لا يطبق YouTube الاختيار على كل فيديو</p>
            </div>}
          </div>}
          <span className="rounded-md bg-white/10 px-2 py-1 text-[10px] text-white/70">{videoId ? "بث مضمّن" : "مشغل آمن"}</span>
          <Button aria-label="ملء الشاشة" size="icon" variant="ghost" onClick={() => (videoRef.current ?? youtubeHostRef.current)?.requestFullscreen()} className="h-8 w-8 text-white hover:bg-white/10"><Maximize2 className="h-4 w-4" /></Button>
        </div>
      </div>
    </div>
  );
}
