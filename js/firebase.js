import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCmZwTWlz-_QDjKR8E7lrVpOKKDsKXFF6s',
  authDomain: 'english-appp-46a29.firebaseapp.com',
  projectId: 'english-appp-46a29',
  storageBucket: 'english-appp-46a29.firebasestorage.app',
  messagingSenderId: '359479713894',
  appId: '1:359479713894:web:7ce32da64d326662c44da7',
  measurementId: 'G-SGH9WWVDZG',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

export function getCurrentUser() {
  return auth.currentUser;
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle() {
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export async function fetchCourseProgress(uid, courseId) {
  const ref = doc(db, 'users', uid, 'progress', courseId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return null;
  }
  return snap.data();
}

export async function writeCourseProgress(uid, courseId, data) {
  const ref = doc(db, 'users', uid, 'progress', courseId);
  const payload = {
    wrongWords: data.wrongWords || [],
    completedDays: data.completedDays || [],
    wordStats: data.wordStats || {},
    recentAttempts: data.recentAttempts || [],
    updatedAt: serverTimestamp(),
  };
  if (data.travelMap) {
    payload.travelMap = data.travelMap;
  }
  await setDoc(ref, payload, { merge: true });
}
