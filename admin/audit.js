// Drop-in replacements for Firestore writes: perform the write, then append an entry to `auditLog`
// (who / when / what). Logging is best-effort and never blocks or fails the original write.
// Batched writes (writeBatch) are not logged.
import { db, auth } from '../firebase-init.js';
import {
  collection, addDoc as fsAdd, setDoc as fsSet, updateDoc as fsUpdate, deleteDoc as fsDelete
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { getProfile } from './permissions.js?v=2';

// Housekeeping fields that would only add noise to the history.
const QUIET = new Set(['previewToken', 'lastLoginAt']);
// Secrets never copied into the history.
const SECRET = new Set(['mcpKeyHash']);

function summarize(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (SECRET.has(k)) continue;
    out[k] = v == null ? '∅' : typeof v === 'object' ? '[…]' : String(v).slice(0, 80);
  }
  return out;
}

function labelOf(data, docId) {
  const d = data || {};
  const person = [d.firstName, d.lastName].filter(Boolean).join(' ');
  return String(d.name || d.title || d.title_fr || person || d.email || d.label || docId).slice(0, 80);
}

async function record(action, collectionId, docId, data) {
  try {
    const user = auth.currentUser;
    if (!user || collectionId === 'auditLog') return;
    const keys = Object.keys(data || {});
    if (keys.length && keys.every(k => QUIET.has(k))) return;
    await fsAdd(collection(db, 'auditLog'), {
      at: new Date().toISOString(),
      uid: user.uid,
      email: user.email || '',
      who: getProfile().name || user.email || '',
      action,
      collection: collectionId,
      docId,
      label: labelOf(data, docId),
      changes: summarize(data),
    });
  } catch (err) {
    console.warn('audit log failed', err);
  }
}

export async function addDoc(colRef, data) {
  const ref = await fsAdd(colRef, data);
  record('create', colRef.id, ref.id, data);
  return ref;
}

export async function setDoc(ref, data, options) {
  await fsSet(ref, data, options);
  record(options?.merge ? 'update' : 'create', ref.parent.id, ref.id, data);
}

export async function updateDoc(ref, ...rest) {
  await fsUpdate(ref, ...rest);
  record('update', ref.parent.id, ref.id, rest.length === 1 ? rest[0] : undefined);
}

export async function deleteDoc(ref) {
  await fsDelete(ref);
  record('delete', ref.parent.id, ref.id);
}
