'use server';

import { adminAuth, adminDb } from '@/lib/firebase/admin-sdk';

export async function createFirebaseStudentProfile(data: {
  fullName: string;
  phone: string;
  email: string;
  password: string;
  parentPhone?: string;
  gender: string;
  governorate: string;
  school?: string;
  grade: string;
}): Promise<{ ok: true; uid: string; role: string } | { ok: false; error: string }> {
  const phone = data.phone.trim();
  if (!/^01[0125][0-9]{8}$/.test(phone)) {
    return { ok: false, error: 'رقم الهاتف المصري غير صحيح' };
  }
  if (!data.fullName.trim() || data.password.length < 6) {
    return { ok: false, error: 'أكمل البيانات وتأكد أن كلمة المرور 6 أحرف على الأقل' };
  }

  let uid: string | undefined;
  try {
    const auth = adminAuth();
    const db = adminDb();
    const existing = await db.collection('users').where('phone', '==', phone).limit(1).get();
    if (!existing.empty) {
      return { ok: false, error: 'رقم الهاتف مسجل بالفعل، يرجى تسجيل الدخول' };
    }

    const user = await auth.createUser({ email: data.email, password: data.password });
    uid = user.uid;
    const role = phone === '01064106070' ? 'admin' : 'student';
    await db.collection('users').doc(uid).create({
      uid,
      fullName: data.fullName.trim(),
      phone,
      parentPhone: data.parentPhone?.trim() || '',
      gender: data.gender,
      governorate: data.governorate,
      school: data.school?.trim() || '',
      grade: data.grade,
      role,
      walletBalance: 0,
      avatarUrl: '',
      createdAt: new Date().toISOString(),
    });
    return { ok: true, uid, role };
  } catch (err: unknown) {
    if (uid) {
      try { await adminAuth().deleteUser(uid); } catch (rollbackError) {
        console.error('Firebase signup rollback failed:', rollbackError);
      }
    }
    const code = (err as { code?: string })?.code;
    if (code === 'auth/email-already-exists') {
      return { ok: false, error: 'رقم الهاتف مسجل بالفعل، يرجى تسجيل الدخول' };
    }
    console.error('Firebase signup server error:', err);
    return {
      ok: false,
      error: err instanceof Error && err.message.includes('FIREBASE_SERVICE_ACCOUNT_KEY')
        ? 'إعداد Firebase Admin غير موجود في Vercel. أضف FIREBASE_SERVICE_ACCOUNT_KEY ثم أعد النشر.'
        : 'تعذر إنشاء الحساب في الخادم. يرجى المحاولة لاحقاً أو التواصل مع الإدارة.',
    };
  }
}
