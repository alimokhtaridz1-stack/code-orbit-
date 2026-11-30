import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectFirestoreEmulator, initializeFirestore, memoryLocalCache, type Firestore } from 'firebase/firestore';
import { emulatorHosts, firebaseSettings, usesEmulators } from '../config';

/**
 * The one Firebase app and Firestore of the page. Started on first use.
 * Firestore keeps data in memory only (no offline storage). This file does not load Firebase Auth:
 * teacher pages add it in auth.ts.
 */
let db: Firestore | undefined;

export function firebaseApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseSettings());
}

export function firestore(): Firestore {
  if (db) return db;
  const store = initializeFirestore(firebaseApp(), { localCache: memoryLocalCache() });
  if (usesEmulators()) {
    const [host, port] = splitHost(emulatorHosts().firestore);
    connectFirestoreEmulator(store, host, port);
  }
  db = store;
  return store;
}

export function splitHost(hostPort: string): [string, number] {
  const at = hostPort.lastIndexOf(':');
  return [hostPort.slice(0, at), Number(hostPort.slice(at + 1))];
}

/** 16 random bytes as 32 lowercase hexadecimal characters, for try IDs. */
export function randomHexId(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
