import { BlueVideoPlayer } from "@/components/course/blue-video-player";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle2, FlaskConical, Gauge, MonitorPlay, Settings2, Subtitles } from "lucide-react";

/**
 * Public demo for the Blue Video Player.
 *
 *  1. HLS (Mux test stream, Big Buck Bunny): the custom blue player with
 *     REAL quality switching — Auto (adaptive) plus every rendition in the
 *     manifest, plus playback speed, volume, seeking, captions, PiP and
 *     fullscreen. hls.js is loaded lazily only for this .m3u8 source.
 *  2. YouTube (Blender official Big Buck Bunny): official IFrame API with
 *     YouTube's native controls; quality/captions stay with YouTube.
 *
 * This page is public (see middleware PUBLIC_PATHS) and uses only
 * legitimate, openly hosted test videos.
 */
export default function VideoPlayerDemoPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6">
      <header className="space-y-2">
        <p className="inline-flex items-center gap-2 rounded-full border border-blue-300/40 bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700 dark:border-blue-400/30 dark:bg-blue-500/10 dark:text-blue-300">
          <FlaskConical className="h-3.5 w-3.5" /> وضع التجربة — Blue Video Player
        </p>
        <h1 className="text-3xl font-black text-slate-900 dark:text-white">معاينة مشغل الفيديو الأزرق</h1>
        <p className="max-w-2xl leading-7 text-slate-600 dark:text-slate-300">
          جرّب التشغيل والإيقاف، اسحب شريط التقدم، غيّر مستوى الصوت والسرعة، وافتح الإعدادات (⚙) لتغيير الجودة
          الفعلية في المشغل الأول. اختصارات لوحة المفاتيح: مسافة للتشغيل، الأسهم للتنقل، M للصوت، F للملء.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
          <MonitorPlay className="h-5 w-5 text-blue-500" /> 1) مشغل مخصص — بث HLS متعدد الجودات
        </h2>
        <BlueVideoPlayer
          demo
          lessonId="demo-hls"
          title="Big Buck Bunny — بث HLS تجريبي (Mux)"
          src="https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
        />
        <ul className="grid gap-2 text-sm leading-7 text-slate-600 dark:text-slate-300 sm:grid-cols-2">
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-blue-500" /> تبديل الجودة الحقيقي من قائمة البث (تلقائي / 144p…1080p) مع الحفاظ على موضع التشغيل.</li>
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-blue-500" /> إعدادات السرعة والترجمة والمسار الصوتي من قائمة الإعدادات.</li>
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-blue-500" /> صورة داخل صورة، ملء الشاشة، واختصارات لوحة مفاتيح كاملة.</li>
          <li className="flex items-start gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-blue-500" /> حفظ موضع المشاهدة والاستئناف عند العودة، مثل دروس المنصة.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
          <Gauge className="h-5 w-5 text-blue-500" /> 2) فيديو YouTube — مشغل رسمي
        </h2>
        <BlueVideoPlayer
          demo
          lessonId="demo-youtube"
          title="Big Buck Bunny — Blender Foundation"
          src="https://www.youtube.com/watch?v=aqz-KE-bpKQ"
        />
        <p className="leading-7 text-slate-600 dark:text-slate-300">
          فيديوهات YouTube تعمل داخل المنصة عبر واجهة IFrame الرسمية: الجودة والترجمات والملء الشاشة من إعدادات
          YouTube داخل الفيديو، وشريط المنصة الأزرق أسفله متزامن مع التشغيل (تشغيل، تقدم، صوت، سرعة).
        </p>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Settings2 className="h-5 w-5 text-blue-500" /> ملاحظات عن الجودة والترجمة
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm leading-7 text-slate-600 dark:text-slate-300">
          <p className="flex items-start gap-2">
            <Subtitles className="mt-1 h-4 w-4 shrink-0 text-blue-500" />
            لا يعرض المشغل خيارات جودة غير موجودة فعليًا في المصدر: البث HLS يعرض جودات المانيفست فقط، والملفات
            المفردة تظهر تنبيهًا بأن الجودة ثابتة، وYouTube يترك الجودة والترجمة لواجهته الرسمية.
          </p>
          <p>
            يُحفظ اختيار الجودة والسرعة في المتصفح ويُطبَّق تلقائيًا على الفيديوهات التالية عند توفره.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
