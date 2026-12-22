'use server';
import { adminAuth, adminDb } from '@/lib/firebase/admin-sdk';
import { coursePrice, hasPaidReceipt, purchaseId } from '@/lib/firebase/course-payment';

export async function buyCourse(courseId: string, idToken?: string): Promise<{ok: boolean; error?: string; alreadyEnrolled?: boolean; charged?: number}> {
  if (!idToken) return {ok: false, error: 'يجب تسجيل الدخول أولاً'};
  try {
    const { uid } = await adminAuth().verifyIdToken(idToken);
    if (!courseId || courseId.includes('/')) return {ok: false, error: 'معرّف الكورس غير صالح'};
    const db = adminDb(), id = purchaseId(uid, courseId);
    const courseRef = db.collection('courses').doc(courseId);
    const userRef = db.collection('users').doc(uid);
    const enrollmentRef = db.collection('enrollments').doc(id);
    const receiptRef = db.collection('wallet_transactions').doc(id);
    const outcome = await db.runTransaction(async tx => {
      const [courseSnap, userSnap, enrollmentSnap, receiptSnap] = await Promise.all([
        tx.get(courseRef), tx.get(userRef), tx.get(enrollmentRef), tx.get(receiptRef),
      ]);
      if (!courseSnap.exists || !(courseSnap.data()?.is_published ?? courseSnap.data()?.isPublished))
        throw new Error('الكورس غير متاح حالياً');
      const course = courseSnap.data()!;
      const price = coursePrice(course);
      if (!userSnap.exists) throw new Error('حساب الطالب غير موجود');
      if (enrollmentSnap.exists && price === 0 && enrollmentSnap.data()?.paymentStatus === 'free')
        return {alreadyEnrolled: true, charged: 0};
      if (enrollmentSnap.exists && receiptSnap.exists && enrollmentSnap.data()?.transactionId === id
        && hasPaidReceipt(enrollmentSnap.data()!, receiptSnap.data()!, uid, courseId))
        return {alreadyEnrolled: true, charged: 0};
      if (receiptSnap.exists) throw new Error('يوجد إيصال سابق يحتاج مراجعة الإدارة؛ لن يتم خصم مبلغ آخر');
      const user = userSnap.data()!;
      const balance = Number(user.walletBalance ?? user.wallet_balance ?? 0);
      if (!Number.isFinite(balance) || balance < 0) throw new Error('بيانات المحفظة غير صالحة. تواصل مع الإدارة');
      if (balance < price) throw new Error(`رصيدك ${balance} ج.م، وسعر الكورس ${price} ج.م. اشحن المحفظة أولاً`);
      const createdAt = new Date().toISOString();
      const after = Math.round((balance - price) * 100) / 100;
      if (price > 0) {
        tx.update(userRef, {walletBalance: after, wallet_balance: after, lastPurchaseCourseId: courseId});
        tx.set(receiptRef, {studentId: uid, courseId, amount: price, type: 'debit', status: 'completed', balanceBefore: balance, balanceAfter: after, description: `شراء كورس: ${course.title}`, createdAt});
      }
      tx.set(enrollmentRef, {studentId: uid, courseId, paymentStatus: price > 0 ? 'completed' : 'free', paidAmount: price, transactionId: price > 0 ? id : null, enrolledAt: createdAt, progress: 0});
      return {alreadyEnrolled: false, charged: price};
    });
    return {ok: true, ...outcome};
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    return {ok: false, error: /permission|unavailable|network|offline|internal/i.test(message)
      ? 'لم يتم تأكيد الشراء. تحقق من الاتصال؛ الكورس لن يُفتح قبل نجاح العملية'
      : message || 'تعذر إتمام الشراء. حاول مرة أخرى'};
  }
}
