"use server";

import { adminAuth, adminDb } from "@/lib/firebase/admin-sdk";
import { collection, doc, getDoc, getDocs, query, where } from "@/lib/firebase/admin-firestore-adapter";
import { REVIEW_4X1_EXAM_ID } from "@/lib/review-4x1-ids";

/** Reveal answer keys only after this authenticated student has submitted. */
export async function getReview4x1Solutions(attemptId: string, token?: string) {
  if (!token || !attemptId || attemptId.includes("/")) return { ok: false as const, solutions: {} };
  try {
    const { uid } = await adminAuth().verifyIdToken(token);
    const db = adminDb();
    const attempt = await getDoc(doc(db, "exam_attempts", attemptId));
    if (!attempt.exists() || attempt.data().studentId !== uid || attempt.data().examId !== REVIEW_4X1_EXAM_ID || attempt.data().status === "in_progress")
      return { ok: false as const, solutions: {} };
    const questions = await getDocs(query(collection(db, "questions"), where("examId", "==", REVIEW_4X1_EXAM_ID)));
    const keys = await Promise.all(questions.docs.map((q) => getDoc(doc(db, "exam_solutions", q.id))));
    const solutions: Record<string, { correctAnswer: string; explanation: string }> = {};
    questions.docs.forEach((q, index) => {
      const key = keys[index];
      if (key.exists() && key.data().examId === REVIEW_4X1_EXAM_ID && key.data().questionId === q.id)
        solutions[q.id] = { correctAnswer: String(key.data().correctAnswer || ""), explanation: String(key.data().explanation || "") };
    });
    return { ok: true as const, solutions };
  } catch {
    return { ok: false as const, solutions: {} };
  }
}
