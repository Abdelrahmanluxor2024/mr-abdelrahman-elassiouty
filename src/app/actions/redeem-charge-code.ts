'use server';

import { adminAuth, adminDb } from '@/lib/firebase/admin-sdk';

export async function redeemChargeCode(codeInput: string, idToken?: string) {
  if (!idToken) return {ok: false as const, error: 'سجّل الدخول أولاً'};
  try {
    const { uid } = await adminAuth().verifyIdToken(idToken);
    const code = codeInput.trim().toUpperCase();
    if (!code) return {ok: false as const, error: 'يرجى إدخال كود الشحن'};
    const db = adminDb();
    const matches = await db.collection('charge_codes').where('code', '==', code).limit(2).get();
    if (matches.empty) return {ok: false as const, error: 'كود الشحن غير صحيح'};
    if (matches.size !== 1) return {ok: false as const, error: 'كود الشحن مكرر؛ تواصل مع الإدارة'};
    const codeRef = matches.docs[0].ref;
    const userRef = db.collection('users').doc(uid);
    const transactionRef = db.collection('wallet_transactions').doc();
    return await db.runTransaction(async tx => {
      const [codeSnap, userSnap] = await Promise.all([tx.get(codeRef), tx.get(userRef)]);
      if (!codeSnap.exists || !userSnap.exists) throw new Error('الحساب أو كود الشحن غير موجود');
      const data = codeSnap.data()!;
      if (data.is_used || data.isUsed) throw new Error('تم استخدام كود الشحن هذا مسبقاً');
      const amount = Number(data.amount);
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isSafeInteger(Math.round(amount * 100)))
        throw new Error('قيمة كود الشحن غير صالحة؛ تواصل مع الإدارة');
      const user = userSnap.data()!;
      const before = Number(user.walletBalance ?? user.wallet_balance ?? 0);
      if (!Number.isFinite(before) || before < 0) throw new Error('رصيد المحفظة غير صالح');
      const after = Math.round((before + amount) * 100) / 100;
      tx.update(codeRef, {is_used: true, isUsed: true, used_by: uid, usedAt: new Date().toISOString()});
      tx.update(userRef, {walletBalance: after, wallet_balance: after});
      tx.set(transactionRef, {studentId: uid, amount, type: 'credit', status: 'completed', balanceBefore: before, balanceAfter: after, description: 'شحن رصيد بكود', createdAt: new Date().toISOString()});
      return {ok: true as const, amount, newBalance: after};
    });
  } catch (error) {
    console.error('Charge-code redemption failed:', error);
    return {ok: false as const, error: error instanceof Error ? error.message : 'حدث خطأ أثناء شحن الكود'};
  }
}
