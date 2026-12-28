import { useState, useEffect } from "react";
import { auth, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "@/lib/firebase";
import { registerStaffAccessRequest, resolveStaffRole, type StaffRole } from "@/lib/staffAccess";

export type { StaffRole } from "@/lib/staffAccess";

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (u) => {
      if (!active) return;
      setUser(u);
      if (!u) {
        setRole(null);
        setLoading(false);
        return;
      }
      try {
        const token = await u.getIdTokenResult(true);
        void registerStaffAccessRequest(u, token.claims).catch(() => undefined);
        const resolved = await resolveStaffRole(u, token.claims);
        if (active) setRole(resolved);
      } catch {
        if (active) setRole(null);
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => { active = false; unsub(); };
  }, []);

  const login = async (email: string, password: string) => {
    return signInWithEmailAndPassword(auth, email, password);
  };

  const logout = async () => {
    return signOut(auth);
  };

  return { user, role, loading, login, logout };
}
