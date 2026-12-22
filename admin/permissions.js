import { db } from '../firebase-init.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

let currentPermissions = {};
let currentProfile = { name: '' };

export function getProfile() { return currentProfile; }

export async function loadPermissions(uid) {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    const data = snap.exists() ? snap.data() : {};
    currentPermissions = data.permissions || {};
    currentProfile = { name: [data.firstName, data.lastName].filter(Boolean).join(' ') };
  } catch (err) {
    console.error('loadPermissions failed', err);
    currentPermissions = {};
  }
  return currentPermissions;
}

export function getPermission(sectionId) {
  return currentPermissions[sectionId] || 'none';
}

export function canRead(sectionId) {
  const level = getPermission(sectionId);
  return level === 'read' || level === 'write';
}

export function canWrite(sectionId) {
  return getPermission(sectionId) === 'write';
}
