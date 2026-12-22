import { adminAuth, adminDb } from './admin-sdk';

/** Verify the caller's Firebase ID token, then use Admin SDK only in this
 * server module. Callers must still enforce owner/course/admin permissions. */
export async function studentDatabase(token?: string) {
  if (!token) throw new Error('سجل الدخول أولاً');
  const decoded = await adminAuth().verifyIdToken(token);
  return { db: adminDb(), uid: decoded.uid };
}
