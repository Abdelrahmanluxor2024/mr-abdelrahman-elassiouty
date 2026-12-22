"use server";
import { doc, getDoc, runTransaction } from "@/lib/firebase/admin-firestore-adapter";
import { adminAuth, adminDb } from "@/lib/firebase/admin-sdk";
import { hasAdminCourseAccess } from "@/lib/firebase/admin-course-access";
export async function completeLesson(lessonId: string, token?: string): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!token) throw new Error("سجّل الدخول أولاً");
    const decoded = await adminAuth().verifyIdToken(token);
    const db = adminDb(), uid = decoded.uid;
    const lesson = await getDoc(doc(db, "lessons", lessonId));
    if (!lesson.exists() || lesson.data().isPublished === false
      || !(await hasAdminCourseAccess(uid, lesson.data().courseId)))
      throw new Error("الدرس غير متاح لحسابك");
    const ref = doc(db, "lesson_progress", `${uid}_${lessonId}`);
    await runTransaction(db, async (tx) => {
      const prior = await tx.get(ref);
      if (!prior.exists()) tx.set(ref, {
        studentId: uid, lessonId, courseId: lesson.data().courseId,
        completedAt: new Date().toISOString(), source: "student_confirmation",
      });
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "تعذر حفظ تقدمك" };
  }
}
