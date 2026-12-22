import { adminDb } from './admin-sdk';
import { coursePrice, hasPaidReceipt, purchaseId } from './course-payment';

/** Server-only equivalent of hasCourseAccess, using Admin Firestore after the
 * caller has authenticated and verified the course entitlement. */
export async function hasAdminCourseAccess(uid: string, courseId: string): Promise<boolean> {
  if (!uid || !courseId || courseId.includes('/')) return false;
  const db = adminDb();
  const courseSnap = await db.collection('courses').doc(courseId).get();
  if (!courseSnap.exists) return false;
  const course = courseSnap.data()!;
  if (!(course.is_published ?? course.isPublished)) return false;
  let price: number;
  try { price = coursePrice(course); } catch { return false; }
  if (price === 0) return true;
  const id = purchaseId(uid, courseId);
  const [enrollmentSnap, receiptSnap] = await Promise.all([
    db.collection('enrollments').doc(id).get(),
    db.collection('wallet_transactions').doc(id).get(),
  ]);
  return enrollmentSnap.exists && receiptSnap.exists
    && enrollmentSnap.data()!.transactionId === id
    && hasPaidReceipt(enrollmentSnap.data()!, receiptSnap.data()!, uid, courseId);
}
