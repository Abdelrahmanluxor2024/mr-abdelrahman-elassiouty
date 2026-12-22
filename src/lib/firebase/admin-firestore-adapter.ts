import type {Firestore as AdminFirestore} from 'firebase-admin/firestore';
import type {
  CollectionReference as ClientCollectionReference,
  DocumentReference as ClientDocumentReference,
  DocumentSnapshot as ClientDocumentSnapshot,
  QuerySnapshot as ClientQuerySnapshot,
} from 'firebase/firestore';

// Server-only bridge preserving the modular Firestore API shape while all
// privileged work executes through Firebase Admin SDK after ID-token checks.
export type Firestore = AdminFirestore;
type Constraint = {kind: 'where' | 'orderBy' | 'limit'; args: unknown[]};
type AdminTransactionFacade = {
  get(ref: any): Promise<any>;
  set(ref: any, data: any, options?: any): AdminTransactionFacade;
  update(ref: any, data: any): AdminTransactionFacade;
  delete(ref: any): AdminTransactionFacade;
};

export function collection(db: AdminFirestore, name: string): ClientCollectionReference<any> {
  return db.collection(name) as unknown as ClientCollectionReference<any>;
}
export function doc(ref: any): ClientDocumentReference<any>;
export function doc(db: AdminFirestore, path: string, id?: string): ClientDocumentReference<any>;
export function doc(dbOrRef: AdminFirestore | any, path?: string, id?: string): ClientDocumentReference<any> {
  const ref = path === undefined ? dbOrRef.doc() : id ? (dbOrRef as AdminFirestore).collection(path).doc(id) : (dbOrRef as AdminFirestore).doc(path);
  return ref as unknown as ClientDocumentReference<any>;
}
export function where(field: string, op: string, value: unknown): Constraint {
  return {kind: 'where', args: [field, op, value]};
}
export function orderBy(field: string, direction?: 'asc' | 'desc'): Constraint {
  return {kind: 'orderBy', args: [field, direction]};
}
export function limit(count: number): Constraint {
  return {kind: 'limit', args: [count]};
}
export function query(ref: any, ...constraints: Constraint[]): any {
  return constraints.reduce((current, constraint) => {
    if (constraint.kind === 'where') return current.where(constraint.args[0], constraint.args[1], constraint.args[2]);
    if (constraint.kind === 'orderBy') return current.orderBy(constraint.args[0], constraint.args[1]);
    return current.limit(constraint.args[0]);
  }, ref);
}
function snapshot(raw: any): any {
  if (Array.isArray(raw.docs)) return {empty: raw.empty, size: raw.size, docs: raw.docs.map(snapshot)};
  return {id: raw.id, ref: raw.ref, exists: () => raw.exists, data: () => raw.data(), get: (field: string) => raw.get(field)};
}
export async function getDoc(ref: any): Promise<ClientDocumentSnapshot<any>> {
  return snapshot(await ref.get()) as ClientDocumentSnapshot<any>;
}
export async function getDocs(ref: any): Promise<ClientQuerySnapshot<any>> {
  return snapshot(await (ref as any).get()) as ClientQuerySnapshot<any>;
}
export async function addDoc(ref: any, data: Record<string, unknown>): Promise<ClientDocumentReference<any>> {
  return await ref.add(data) as unknown as ClientDocumentReference<any>;
}
export async function setDoc(ref: any, data: Record<string, unknown>, options?: any): Promise<void> {
  await ref.set(data, options);
}
export async function updateDoc(ref: any, data: Record<string, unknown>): Promise<void> {
  await ref.update(data);
}
export async function deleteDoc(ref: any): Promise<void> {
  await ref.delete();
}
export function writeBatch(db: AdminFirestore): any {
  const batch = db.batch();
  const facade: any = {};
  facade.set = (...args: any[]) => { (batch.set as any)(...args); return facade; };
  facade.update = (...args: any[]) => { (batch.update as any)(...args); return facade; };
  facade.delete = (...args: any[]) => { (batch.delete as any)(...args); return facade; };
  facade.commit = () => batch.commit();
  return facade;
}
export async function runTransaction<T>(db: AdminFirestore, callback: (tx: AdminTransactionFacade) => Promise<T>): Promise<T> {
  return db.runTransaction((raw) => {
    const tx: AdminTransactionFacade = {
      get: async (ref) => snapshot(await raw.get(ref)),
      set: (ref, data, options) => { raw.set(ref, data, options); return tx; },
      update: (ref, data) => { raw.update(ref, data); return tx; },
      delete: (ref) => { raw.delete(ref); return tx; },
    };
    return callback(tx);
  });
}
