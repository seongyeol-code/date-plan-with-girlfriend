import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

/**
 * 원인을 찾을 수 있게 콘솔에만 남긴다. 이메일 같은 개인정보는 넣지 않고,
 * 화면에는 부르는 쪽에서 쉬운 문장을 따로 보여준다.
 */
export function logFirestoreError(
  error: unknown,
  operation: 'create' | 'update' | 'delete' | 'list' | 'get' | 'write',
  path: string,
): void {
  console.error('Firestore error', {
    operation,
    path,
    signedIn: auth.currentUser !== null,
    emailVerified: auth.currentUser?.emailVerified ?? null,
    message: error instanceof Error ? error.message : String(error),
  });
}
