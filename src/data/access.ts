// Teacher access records in Firestore. This file loads on first use, so the sign-in page does not
// download Firestore before anyone has signed in. The Firestore functions are named imports on
// purpose: importing the whole firebase/firestore namespace would keep every Firestore feature in
// the download, used or not.
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { firestore } from './firebase';
import type { TeacherRequestDoc } from './schema';

/** True when a document exists at this path, read from the server. */
export async function recordExists(path: string): Promise<boolean> {
  return (await getDocFromServer(doc(firestore(), path))).exists();
}

/** Stores an access request with this name and email. */
export async function sendAccessRequest(uid: string, name: string, email: string): Promise<void> {
  const data: TeacherRequestDoc<ReturnType<typeof serverTimestamp>> = { name, email, createdAt: serverTimestamp() };
  await setDoc(doc(firestore(), 'teacherRequests', uid), data);
}

/** Deletes this person's access request. */
export async function deleteAccessRequest(uid: string): Promise<void> {
  await deleteDoc(doc(firestore(), 'teacherRequests', uid));
}
