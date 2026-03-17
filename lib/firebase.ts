import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth, setPersistence, browserLocalPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyCp_5I81hAzoaTDyJBapkp1MqUbNfq3lWA",
  authDomain: "nexora-a8162.firebaseapp.com",
  databaseURL: "https://nexora-a8162-default-rtdb.firebaseio.com",
  projectId: "nexora-a8162",
  storageBucket: "nexora-a8162.firebasestorage.app",
  messagingSenderId: "911250666210",
  appId: "1:911250666210:web:31c2a0cf941a7484e6a4bb",
  measurementId: "G-PKC6P4RS2C"
};

// Initialize Firebase (singleton pattern)
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

console.log('🔥 Firebase initialized:', {
  projectId: firebaseConfig.projectId,
  hasAuth: !!auth,
  hasDb: !!db,
  appName: app.name,
});

// CRITICAL: Set auth persistence IMMEDIATELY (synchronous, before any auth operations)
// This MUST happen before any login/signup operations
// Default is already LOCAL persistence, but we set it explicitly to be sure
if (typeof window !== 'undefined') {
  console.log('🔐 Setting Firebase Auth persistence to localStorage...');
  // Note: Firebase Auth defaults to LOCAL persistence in web browsers
  // But we explicitly set it here to ensure it's enabled
  setPersistence(auth, browserLocalPersistence)
    .then(() => {
      console.log('✅ Auth persistence enabled - users will stay logged in!');
    })
    .catch((error) => {
      console.error('❌ Failed to set auth persistence:', error);
    });
}

// Analytics (client-side only)
let analytics: ReturnType<typeof getAnalytics> | null = null;
if (typeof window !== 'undefined') {
  isSupported().then(yes => {
    if (yes) {
      analytics = getAnalytics(app);
      console.log('📊 Firebase Analytics initialized');
    } else {
      console.log('⚠️ Firebase Analytics not supported');
    }
  });
}

export { app, auth, db, analytics };
