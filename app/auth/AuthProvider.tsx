'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut, 
  onAuthStateChanged,
  User as FirebaseUser 
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, serverTimestamp, onSnapshot, DocumentSnapshot } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';

export type AuthUser = {
  uid: string;
  email: string;
  name?: string | null;
  created_at?: any;
};

type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  isGuest: boolean;
  interests: string[] | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  continueAsGuest: () => void;
  saveInterests: (interests: string[]) => Promise<void>;
  refresh: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const GUEST_KEY = 'mutify_guest';
const GUEST_INTERESTS_KEY = 'mutify_guest_interests';

function readGuestInterests(): string[] {
  try {
    const raw = localStorage.getItem(GUEST_INTERESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => typeof x === 'string')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
  } catch {
    return [];
  }
}

function writeGuestInterests(interests: string[]) {
  localStorage.setItem(GUEST_INTERESTS_KEY, JSON.stringify(interests.slice(0, 20)));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [interests, setInterests] = useState<string[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const setGuest = useCallback((v: boolean) => {
    setIsGuest(v);
    try {
      if (v) localStorage.setItem(GUEST_KEY, '1');
      else localStorage.removeItem(GUEST_KEY);
    } catch {
      // ignore
    }
  }, []);

  // Setup real-time listener for user data from Firestore
  const setupUserListener = useCallback((firebaseUser: FirebaseUser) => {
    console.log('🔄 [setupUserListener] Setting up real-time listener for user:', firebaseUser.email);
    console.log('🔑 [setupUserListener] User ID:', firebaseUser.uid);
    const startTime = Date.now();
    
    // Create real-time listener
    const userDocRef = doc(db, 'users', firebaseUser.uid);
    
    const unsubscribe = onSnapshot(
      userDocRef,
      (snapshot: DocumentSnapshot) => {
        const fetchTime = Date.now() - startTime;
        console.log(`📡 [setupUserListener] Real-time update received in ${fetchTime}ms`);
        
        if (snapshot.exists()) {
          const data = snapshot.data();
          console.log('✅ [setupUserListener] User document found in Firestore');
          console.log('📊 [setupUserListener] Data:', { 
            email: firebaseUser.email,
            hasInterests: Array.isArray(data.interests),
            interestsCount: data.interests?.length || 0,
            interests: data.interests || []
          });
          
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            name: data.name || null,
            created_at: data.created_at || null,
          });
          setInterests(Array.isArray(data.interests) ? data.interests : []);
          
          console.log('✅ [setupUserListener] App state updated with user data');
        } else {
          console.warn('⚠️ [setupUserListener] User document NOT found in Firestore!');
          console.warn('⚠️ [setupUserListener] Creating default user state (empty interests)');
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            name: null,
            created_at: null,
          });
          setInterests([]);
        }
      },
      (error: Error) => {
        const errorTime = Date.now() - startTime;
        console.error(`❌ [setupUserListener] Firestore error after ${errorTime}ms:`, error);
        console.error(`❌ [setupUserListener] Error details:`, error.message);
        
        // If Firestore fails, still set basic user info so app doesn't break
        console.warn('⚠️ [setupUserListener] Firestore read failed - setting user with empty interests');
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          name: null,
          created_at: null,
        });
        setInterests([]);
      }
    );
    
    // Get ID token
    firebaseUser.getIdToken()
      .then(idToken => {
        console.log('🔑 [setupUserListener] Firebase ID token obtained');
        setToken(idToken);
      })
      .catch(tokenError => {
        console.error('❌ [setupUserListener] Failed to get ID token:', tokenError);
        setToken(null);
      });
    
    console.log('✅ [setupUserListener] Real-time listener now active and waiting for updates');
    return unsubscribe;
  }, []);

  const refresh = useCallback(async () => {
    console.log('🔄 [refresh] Manual refresh triggered');
    const currentUser = auth.currentUser;
    if (currentUser) {
      // Force token refresh
      try {
        const idToken = await currentUser.getIdToken(true);
        setToken(idToken);
        console.log('✅ [refresh] Token refreshed');
      } catch (error) {
        console.error('❌ [refresh] Token refresh failed:', error);
      }
    } else {
      console.log('🚪 [refresh] No user, clearing state');
      setUser(null);
      setInterests(null);
      setToken(null);
    }
  }, []);

  // Listen to Firebase auth state changes and setup real-time data listener
  useEffect(() => {
    console.log('🔐 [AuthProvider] Initializing auth + real-time listeners');
    console.log('🔍 [AuthProvider] Checking for existing session in localStorage...');
    
    // Debug: Check what's in localStorage
    if (typeof window !== 'undefined') {
      const firebaseKeys = Object.keys(localStorage).filter(k => k.startsWith('firebase:'));
      console.log('🔍 [AuthProvider] Firebase keys in localStorage:', firebaseKeys.length > 0 ? firebaseKeys : 'NONE');
    }
    
    const guest = localStorage.getItem(GUEST_KEY) === '1';
    if (guest) {
      console.log('👤 [AuthProvider] Guest mode detected from localStorage');
      setIsGuest(true);
      setUser(null);
      setToken(null);
      setInterests(readGuestInterests());
      setIsLoading(false);
      return;
    }

    let unsubscribeUserData: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        console.log('✅ [AuthProvider] Firebase session found! Auto-login successful');
        console.log('📧 [AuthProvider] User email:', firebaseUser.email);
        console.log('🔑 [AuthProvider] User ID:', firebaseUser.uid);
        console.log('✅ [AuthProvider] Session is persisted - user will stay logged in on reload!');
      } else {
        console.log('❌ [AuthProvider] No Firebase session found in localStorage');
        console.log('🔓 [AuthProvider] User needs to login');
      }
      
      // Clean up previous user data listener if exists
      if (unsubscribeUserData) {
        console.log('🧹 [AuthProvider] Cleaning up previous user data listener');
        unsubscribeUserData();
        unsubscribeUserData = null;
      }
      
      if (firebaseUser) {
        console.log('📡 [AuthProvider] Setting up real-time Firestore listener...');
        unsubscribeUserData = setupUserListener(firebaseUser);
      } else {
        console.log('🚪 [AuthProvider] No user - clearing app state');
        setUser(null);
        setToken(null);
        setInterests(null);
      }
      
      setIsLoading(false);
      console.log('🏁 [AuthProvider] Auth initialization complete');
    });

    return () => {
      console.log('🔚 [AuthProvider] Cleaning up all listeners');
      unsubscribeAuth();
      if (unsubscribeUserData) {
        unsubscribeUserData();
      }
    };
  }, [setupUserListener]);

  const login = useCallback(
    async (email: string, password: string) => {
      try {
        console.log('🔐 [login] Attempting login for:', email);
        
        const userCredential = await signInWithEmailAndPassword(auth, email, password);
        
        console.log('✅ [login] Login successful!');
        console.log('💾 [login] Firebase Auth will save session to localStorage automatically');
        console.log('🔑 [login] User ID:', userCredential.user.uid);
        
        setGuest(false);
        
        // Session is automatically saved by Firebase Auth (due to persistence setting)
        console.log('🔄 [login] Real-time listener will fetch user data...');
      } catch (error: any) {
        console.error('❌ [login] Login error:', error);
        throw new Error(error.message || 'Login failed');
      }
    },
    [setGuest],
  );

  const signup = useCallback(
    async (name: string, email: string, password: string) => {
      try {
        console.log('📝 [signup] Creating new user:', email);
        
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const uid = userCredential.user.uid;
        
        console.log('✅ [signup] Firebase Auth account created!');
        console.log('💾 [signup] Firebase Auth saving session to localStorage automatically...');
        console.log('🔑 [signup] User ID:', uid);
        
        console.log('💾 [signup] Creating user document in Firestore...');
        // Create user document in Firestore
        await setDoc(doc(db, 'users', uid), {
          email,
          name: name || null,
          interests: [],
          created_at: serverTimestamp(),
        });
        
        console.log('✅ [signup] User document created in Firestore');
        
        setGuest(false);
        
        // Session is automatically saved by Firebase Auth (due to persistence setting)
        console.log('✅ [signup] Signup complete! Session persisted to localStorage');
        console.log('🔄 [signup] Real-time listener will activate via onAuthStateChanged');
      } catch (error: any) {
        console.error('❌ [signup] Signup error:', error);
        throw new Error(error.message || 'Signup failed');
      }
    },
    [setGuest],
  );

  const logout = useCallback(async () => {
    console.log('🚪 [logout] Logging out user...');
    console.log('🧹 [logout] Clearing Firebase session from localStorage');
    
    try {
      await signOut(auth); // Clears Firebase auth session from localStorage
      
      console.log('🧹 [logout] Clearing app state');
      setUser(null);
      setToken(null);
      setGuest(false);
      setInterests(null);
      
      console.log('✅ [logout] Logout complete - session cleared');
      console.log('🔓 [logout] Next visit will require login');
    } catch (error) {
      console.error('❌ [logout] Logout error:', error);
    }
  }, [setGuest]);

  const continueAsGuest = useCallback(() => {
    // allow app usage without Firebase auth
    setUser(null);
    setToken(null);
    setGuest(true);
    setInterests(readGuestInterests());
  }, [setGuest]);

  const saveInterests = useCallback(
    async (newInterests: string[]) => {
      console.log('🎯 [saveInterests] Starting...', { newInterests });
      
      const cleaned = (newInterests || [])
        .filter((x) => typeof x === 'string')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);

      console.log('🎯 [saveInterests] Cleaned interests:', cleaned);

      if (cleaned.length === 0) {
        console.error('❌ [saveInterests] No interests selected');
        throw new Error('Select at least 1 interest.');
      }

      // Guest: store locally
      if (isGuest) {
        console.log('👤 [saveInterests] Guest mode - saving to localStorage');
        writeGuestInterests(cleaned);
        setInterests(cleaned);
        console.log('✅ [saveInterests] Guest interests saved successfully');
        return;
      }

      if (!user?.uid) {
        console.error('❌ [saveInterests] User not logged in');
        throw new Error('Not logged in');
      }

      console.log('🔥 [saveInterests] Saving to Firestore for user:', user.uid);
      
      try {
        const startTime = Date.now();
        
        // Use setDoc with merge:true to create document if it doesn't exist
        // This handles both signup (new user) and login (existing user without document)
        await setDoc(doc(db, 'users', user.uid), {
          email: user.email,
          name: user.name || null,
          interests: cleaned,
          updated_at: serverTimestamp(),
        }, { merge: true });
        
        const endTime = Date.now();
        console.log(`✅ [saveInterests] Firestore save completed in ${endTime - startTime}ms`);
        console.log('💾 [saveInterests] Document created/updated with interests');
        
        setInterests(cleaned);
        console.log('✅ [saveInterests] Local state updated, all done!');
      } catch (error) {
        console.error('❌ [saveInterests] Error saving interests:', error);
        throw new Error('Failed to save interests');
      }
    },
    [isGuest, user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, token, isGuest, interests, isLoading, login, signup, logout, continueAsGuest, saveInterests, refresh }),
    [user, token, isGuest, interests, isLoading, login, signup, logout, continueAsGuest, saveInterests, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

