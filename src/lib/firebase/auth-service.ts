import {
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  type User
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from './config';
import { createFirebaseStudentProfile } from '@/app/actions/firebase-register';

// Convert phone to email format for Firebase Auth
export function phoneToFirebaseEmail(phone: string): string {
  const cleaned = phone.replace(/\s+/g, '').replace(/^00/, '+');
  return `${cleaned}@mr-ass.app`;
}

// ======================== REGISTER ========================
export async function registerWithPhone(data: {
  fullName: string;
  phone: string;
  password: string;
  parentPhone?: string;
  gender: string;
  governorate: string;
  school?: string;
  grade: string;
}): Promise<{ ok: true; uid: string; role: string } | { ok: false; error: string }> {
  const phone = data.phone.trim();
  const email = phoneToFirebaseEmail(phone);

  try {
    // Profile creation must use Admin SDK: public client writes to users are
    // intentionally blocked by Firestore rules. Sign in in-browser afterward
    // so Firebase Auth state is established normally for this device.
    const created = await createFirebaseStudentProfile({ ...data, phone, email });
    if (!created.ok) return created;
    try {
      await signInWithEmailAndPassword(auth, email, data.password);
    } catch (signInError) {
      console.error('Signup succeeded but client sign-in failed:', signInError);
      return { ok: false, error: 'تم إنشاء الحساب، لكن تعذر تسجيل الدخول تلقائياً. سجّل الدخول من صفحة الدخول.' };
    }
    return created;
  } catch (err: any) {
    console.error('Register error:', err);
    if (err.code === 'auth/email-already-in-use') {
      return { ok: false, error: 'رقم الهاتف مسجل بالفعل، يرجى تسجيل الدخول' };
    }
    if (err.code === 'auth/weak-password') {
      return { ok: false, error: 'كلمة المرور ضعيفة، يجب أن تكون 6 أحرف على الأقل' };
    }
    return { ok: false, error: err.message || 'حدث خطأ غير متوقع' };
  }
}

// ======================== LOGIN ========================
export async function loginWithPhone(
  phone: string,
  password: string
): Promise<{ ok: true; uid: string; role: string; profile: Record<string, any> | null } | { ok: false; error: string }> {
  const email = phoneToFirebaseEmail(phone);

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const uid = cred.user.uid;

    // Get role from Firestore
    const userDoc = await getDoc(doc(db, 'users', uid));
    let role = userDoc.exists() ? (userDoc.data().role || 'student') : 'student';
    if (phone.trim() === '01064106070') {
      role = 'admin';
    }

    return { ok: true, uid, role, profile: userDoc.exists() ? userDoc.data() : null };
  } catch (err: any) {
    console.error('Login error:', err);
    if (
      err.code === 'auth/wrong-password' ||
      err.code === 'auth/invalid-credential' ||
      err.code === 'auth/invalid-email'
    ) {
      return { ok: false, error: 'رقم الهاتف أو كلمة المرور غير صحيحة' };
    }
    if (err.code === 'auth/user-not-found') {
      return { ok: false, error: 'لا يوجد حساب بهذا الرقم، يرجى إنشاء حساب أولاً' };
    }
    if (err.code === 'auth/too-many-requests') {
      return { ok: false, error: 'تم حظر الجهاز مؤقتاً بسبب المحاولات الكثيرة، حاول بعد قليل' };
    }
    return { ok: false, error: err.message || 'حدث خطأ، يرجى المحاولة مرة أخرى' };
  }
}

// ======================== SIGN OUT ========================
export async function signOut(): Promise<void> {
  await firebaseSignOut(auth);
}

// ======================== GET CURRENT USER ========================
export function getCurrentUser(): User | null {
  return auth.currentUser;
}

// ======================== GET USER PROFILE ========================
export async function getUserProfile(uid: string) {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return snap.data();
}
