import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

if (!getApps().length) {
  initializeApp({
    credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
  });
}

// Même surface qu'avant (admin.auth() / admin.firestore()) pour les appelants existants.
const admin = { auth: () => getAuth(), firestore: () => getFirestore() };

export { admin };

export async function verifyToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) throw new Error('No token');
  return admin.auth().verifyIdToken(token);
}
