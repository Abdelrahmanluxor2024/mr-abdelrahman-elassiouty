import { adminAuth, adminDb } from './admin-sdk';
import { doc, getDoc } from './admin-firestore-adapter';
export async function adminDatabase(token?: string) {
  if (!token) throw new Error('سجّل الدخول بحساب المسؤول');
  const { uid } = await adminAuth().verifyIdToken(token);
  const db = adminDb();
  const profile = await getDoc(doc(db, 'users', uid));
  if (!profile.exists() || profile.data()?.role !== 'admin')
    throw new Error('هذا الإجراء للمسؤول فقط');
  return { db, uid };
}
