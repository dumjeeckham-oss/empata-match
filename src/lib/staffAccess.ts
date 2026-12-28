import { doc, getDocFromServer, serverTimestamp, setDoc } from "firebase/firestore";
import { db, type User } from "@/lib/firebase";
import { STAFF_ACCESS_COLLECTION, STAFF_ACCESS_REQUESTS_COLLECTION } from "@/lib/collectionNames";

export type StaffRole = "admin" | "social_worker";
export interface StaffAccessRequest { email: string; emailVerified: boolean; requestedAt?: unknown; }
export interface StaffAccessGrant { email: string; role: "social_worker"; active: boolean; updatedBy: string; updatedAt?: unknown; }

// The UID is immutable. A managed grant overrides the legacy social_worker claim.
export async function resolveStaffRole(user: User, claims?: Record<string, unknown>): Promise<StaffRole | null> {
  const tokenClaims = claims || (await user.getIdTokenResult()).claims;
  if (tokenClaims.role === "admin") return "admin";
  const grant = await getDocFromServer(doc(db, STAFF_ACCESS_COLLECTION, user.uid));
  if (!grant.exists()) return tokenClaims.role === "social_worker" ? "social_worker" : null;
  const data = grant.data() as StaffAccessGrant;
  const email = String(tokenClaims.email || "").toLowerCase();
  return data.active === true && data.role === "social_worker" && data.email === email
    && (tokenClaims.role === "social_worker" || tokenClaims.email_verified === true) ? "social_worker" : null;
}

const pendingRequests = new Map<string, Promise<void>>();

// Signed-in accounts can request access only for their own Firebase UID.
export function registerStaffAccessRequest(user: User, claims: Record<string, unknown>): Promise<void> {
  if (claims.role === "admin" || typeof claims.email !== "string") return Promise.resolve();
  const key = JSON.stringify([user.uid, claims.email, claims.email_verified === true]);
  const pending = pendingRequests.get(key);
  if (pending) return pending;
  const operation = writeStaffAccessRequest(user, claims).catch((error: unknown) => {
    pendingRequests.delete(key);
    throw error;
  });
  pendingRequests.set(key, operation);
  return operation;
}

async function writeStaffAccessRequest(user: User, claims: Record<string, unknown>) {
  if (claims.role === "admin" || typeof claims.email !== "string") return;
  const email = claims.email.toLowerCase();
  const emailVerified = claims.email_verified === true;
  const ref = doc(db, STAFF_ACCESS_REQUESTS_COLLECTION, user.uid);
  const existing = await getDocFromServer(ref);
  if (existing.exists() && existing.data().email === email && existing.data().emailVerified === emailVerified) return;
  await setDoc(ref, { email, emailVerified, requestedAt: serverTimestamp() });
}

export async function setSocialWorkerAccess(actor: User, uid: string, email: string, active: boolean) {
  if (await resolveStaffRole(actor) !== "admin") throw new Error("센터장 권한이 필요합니다.");
  await setDoc(doc(db, STAFF_ACCESS_COLLECTION, uid), {
    email, role: "social_worker", active, updatedBy: actor.uid, updatedAt: serverTimestamp(),
  });
}
