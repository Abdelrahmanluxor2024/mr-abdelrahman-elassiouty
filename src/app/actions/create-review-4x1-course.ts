"use server";

import { adminDatabase } from "@/lib/firebase/admin-database";
import { collection, doc, runTransaction } from "@/lib/firebase/admin-firestore-adapter";
import { REVIEW_4X1_COURSE_ID, REVIEW_4X1_EXAM_ID, REVIEW_4X1_LESSON_1_ID, REVIEW_4X1_LESSON_2_ID } from "@/lib/review-4x1-ids";
import { REVIEW_4X1_PDF_URL, review4x1Questions } from "@/lib/review-4x1-content";

const firstVideo = "https://youtu.be/pp3glW2xRjY?si=UbMuTxe-cmIkzG1R";
const secondVideo = "https://youtu.be/slWw2uPUx2E?si=0dNLWGMwBqmmQJCg";

/** One-time, idempotent setup. Never overwrites a teacher-created document. */
export async function createReview4x1Course(token?: string) {
  try {
    // This seeds the real course database only on the production deployment;
    // preview deploys must never mutate production course data.
    if (process.env.VERCEL_ENV !== "production")
      return { ok: true, changed: false, message: "تُنفذ تهيئة الكورس على نسخة الإنتاج فقط." };
    const { db } = await adminDatabase(token);
    const courseRef = doc(db, "courses", REVIEW_4X1_COURSE_ID);
    const lesson1Ref = doc(db, "lessons", REVIEW_4X1_LESSON_1_ID);
    const lesson2Ref = doc(db, "lessons", REVIEW_4X1_LESSON_2_ID);
    const examRef = doc(db, "exams", REVIEW_4X1_EXAM_ID);
    const questionRefs = review4x1Questions.map((q) => doc(db, "questions", q.id));
    const solutionRefs = review4x1Questions.map((q) => doc(db, "exam_solutions", q.id));
    const created = await runTransaction(db, async (tx) => {
      const allRefs = [courseRef, lesson1Ref, lesson2Ref, examRef, ...questionRefs, ...solutionRefs];
      const rows = await Promise.all(allRefs.map((ref) => tx.get(ref)));
      if (rows.some((row) => row.exists())) {
        if (rows.every((row) => row.exists())) return false;
        throw new Error("وجدت بيانات جزئية بنفس المعرّفات؛ لم أغيّر أي مستند. راجع قاعدة البيانات قبل الإعادة.");
      }
      const now = new Date().toISOString();
      tx.set(courseRef, {
        title: "مراجعة 4X1 بكالوريا",
        description: "مراجعة نحو البكالوريا: التوابع وحروف العطف، مع محاضرتين وامتحان تفاعلي ومذكرة PDF.",
        price: 150, is_free: false, isFree: false,
        is_published: true, isPublished: true,
        sequentialLearning: true,
        duration_hours: 1, durationHours: 1,
        thumbnail_url: "/images/review-4x1-baccalaureate.png",
        thumbnailUrl: "/images/review-4x1-baccalaureate.png",
        modules: [{ id: "review-4x1-module", title: "مراجعة 4X1 — النحو" }],
        lessonsCount: 2, homeworkCount: 1, revision: 1,
        createdAt: now, created_at: now, updatedAt: now,
      });
      tx.set(lesson1Ref, {
        courseId: REVIEW_4X1_COURSE_ID, title: "المحاضرة الأولى — مراجعة العطف",
        description: "شاهد الشرح ثم أجب عن الامتحان قبل الانتقال للمحاضرة التالية.",
        moduleId: "review-4x1-module", moduleTitle: "مراجعة 4X1 — النحو",
        orderIndex: 1, isPublished: true,
        videos: [{ id: "review-4x1-video-1", title: "فيديو المحاضرة الأولى", url: firstVideo }],
        videoUrl: firstVideo, files: [], pdfUrl: "", isPdfLocked: false,
        createdAt: now, updatedAt: now,
      });
      tx.set(lesson2Ref, {
        courseId: REVIEW_4X1_COURSE_ID, title: "المحاضرة الثانية — استكمال المراجعة",
        description: "تُفتح بعد اجتياز امتحان المحاضرة الأولى بأكثر من نصف الدرجة.",
        moduleId: "review-4x1-module", moduleTitle: "مراجعة 4X1 — النحو",
        orderIndex: 2, isPublished: true,
        videos: [{ id: "review-4x1-video-2", title: "فيديو المحاضرة الثانية", url: secondVideo }],
        videoUrl: secondVideo,
        files: [{ id: "review-4x1-arabic-pdf", title: "بحث العربي_ — PDF", url: REVIEW_4X1_PDF_URL, locked: false }],
        pdfUrl: REVIEW_4X1_PDF_URL, isPdfLocked: false,
        createdAt: now, updatedAt: now,
      });
      tx.set(examRef, {
        courseId: REVIEW_4X1_COURSE_ID, lessonId: REVIEW_4X1_LESSON_1_ID,
        title: "امتحان مراجعة العطف — المحاضرة الأولى",
        description: "٨ اختيار من متعدد وسؤالان مقاليان. تظهر مراجعة الإجابات النموذجية والشرح بعد التسليم.",
        durationMinutes: 20, totalMarks: 12, passingMarks: 7,
        maxAttempts: 3, antiCheat: true, isActive: true,
        questionsCount: 10, createdAt: now, updatedAt: now,
      });
      review4x1Questions.forEach((q) => {
        // Keep the key and worked explanation in the admin-only collection; the
        // student-readable question documents contain prompts and choices only.
        tx.set(doc(db, "questions", q.id), {
          examId: REVIEW_4X1_EXAM_ID,
          questionText: q.questionText,
          questionType: q.questionType,
          marks: q.marks,
          options: q.options,
          orderIndex: q.orderIndex,
          createdAt: now,
        });
        tx.set(doc(db, "exam_solutions", q.id), {
          examId: REVIEW_4X1_EXAM_ID,
          questionId: q.id,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          createdAt: now,
        });
      });
      return true;
    });
    return { ok: true, changed: created, message: created ? "تم إنشاء كورس مراجعة 4X1 بسعر 150 جنيه والمحاضرتين وامتحان الـ10 أسئلة." : "الكورس موجود بالفعل؛ لم أكرر أو أستبدل أي بيانات." };
  } catch (error) {
    return { ok: false, changed: false, message: error instanceof Error ? error.message : "تعذر إنشاء الكورس" };
  }
}
