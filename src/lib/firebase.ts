import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { getFirestore, connectFirestoreEmulator, collection, doc, getDocs, getDoc, addDoc, updateDoc, deleteDoc, writeBatch, query, where, orderBy, onSnapshot, Timestamp, type DocumentData, type QueryConstraint } from "firebase/firestore";
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged, type User } from "firebase/auth";

const productionFirebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyAAGBRs52_BpWvG9t6NOwR7mgPBNkB_LH4",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "dong100-51735.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "dong100-51735",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "dong100-51735.appspot.com",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "296812929766",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:296812929766:web:27f889ead244d8b9e65127"
};

// 개발 환경도 명시적으로 false를 지정하면 실제 Firebase 인증을 검증할 수 있다.
// 기본값은 기존 안전 동작(개발 중 Emulator)으로 유지한다.
export const usingFirebaseEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === "true"
  || (import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS !== "false");
const demoProjectId = import.meta.env.VITE_FIREBASE_DEMO_PROJECT_ID || "demo-dongbaek-forms";
export const firebaseConfig: FirebaseOptions = usingFirebaseEmulators
  ? {
      apiKey: "demo-api-key",
      authDomain: `${demoProjectId}.firebaseapp.com`,
      projectId: demoProjectId,
      storageBucket: `${demoProjectId}.appspot.com`,
      messagingSenderId: "000000000000",
      appId: "1:000000000000:web:emulator",
    }
  : productionFirebaseConfig;

/**
 * 배포 환경(GitHub Pages/Vite)에서 환경변수 누락으로 Firebase 설정이 깨지는 문제를 방지하기 위해
 * Firebase Config를 100% 하드코딩하고, 앱 중복 초기화도 안전하게 방지합니다.
 */
// Never initialize the production project on the attendance staging host.
if (window.location.hostname === "dongbaek-attendance-admin-staging.pages.dev" ||
    window.location.hostname.endsWith(".dongbaek-attendance-admin-staging.pages.dev")) {
  if (usingFirebaseEmulators ||
      firebaseConfig.projectId !== "dongbaek-attendance-test" ||
      firebaseConfig.authDomain !== "dongbaek-attendance-test.firebaseapp.com" ||
      firebaseConfig.apiKey !== "AIzaSyDQeHvSQ_kxW6T8DgSE9c1tLprC_xQubfQ" ||
      firebaseConfig.appId !== "1:945428600433:web:7055d034ed506c5f27edd0") {
    throw new Error("테스트 Firebase 설정이 일치하지 않아 초기화를 차단했습니다.");
  }
}
export let app: FirebaseApp;
try {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
} catch (e) {
  console.error("Firebase 초기화 자체 실패:", e);
  throw e;
}

/**
 * 핵심: 현재 운영 데이터는 Firestore 기본 데이터베이스 (default)에 저장됩니다.
 * 따라서 named databaseId를 강제하지 않고 getFirestore(app)로 기본 DB를 사용합니다.
 */
export const db = getFirestore(app);
export const auth = getAuth(app);

if (usingFirebaseEmulators) {
  // demo-* 프로젝트만 허용하여 실수로 운영 Firebase에 연결되는 것을 차단한다.
  if (!app.options.projectId?.startsWith("demo-")) throw new Error("Emulator는 demo-* 프로젝트 ID에서만 실행할 수 있습니다.");
  connectFirestoreEmulator(db, "127.0.0.1", 8081);
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
}

try {
  console.log(usingFirebaseEmulators ? "Firebase Emulator 연결:" : "Firebase 연결 시도 중... 프로젝트 ID:", app.options.projectId);
  console.log("Firestore 로딩 성공 여부:", !!db);
  console.log("🔥 Firebase 연결 엔진 기동 성공:", db.app.options.projectId);
} catch (e) {
  console.error("Firebase 초기화 후 로그 출력 실패:", e);
}

export {
  collection, doc, getDocs, getDoc, addDoc, updateDoc, deleteDoc, writeBatch,
  query, where, orderBy, onSnapshot, Timestamp,
  signInWithEmailAndPassword, signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged,
  type User, type DocumentData, type QueryConstraint
};
