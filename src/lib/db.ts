import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { MediaEntry } from '../types/media';

interface CinemaDBSchema extends DBSchema {
  media_entries: {
    key: string;
    value: MediaEntry;
  };
}

const DB_NAME = 'archival-cinema-db';
const DB_VERSION = 1;
const STORE_NAME = 'media_entries';

let dbPromise: Promise<IDBPDatabase<CinemaDBSchema>> | null = null;

function getDB(): Promise<IDBPDatabase<CinemaDBSchema>> | null {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return null;
  }
  if (!dbPromise) {
    dbPromise = openDB<CinemaDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getCachedMediaEntries(): Promise<MediaEntry[]> {
  try {
    const db = await getDB();
    if (!db) return [];
    const all = await db.getAll(STORE_NAME);
    return all.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  } catch (err) {
    console.warn('IndexedDB read failed:', err);
    return [];
  }
}

export async function replaceCachedMediaEntries(entries: MediaEntry[]): Promise<void> {
  try {
    const db = await getDB();
    if (!db) return;
    const tx = db.transaction(STORE_NAME, 'readwrite');
    await tx.store.clear();
    for (const entry of entries) {
      await tx.store.put(entry);
    }
    await tx.done;
  } catch (err) {
    console.warn('IndexedDB replaceAll failed:', err);
  }
}

export async function putCachedMediaEntry(entry: MediaEntry): Promise<void> {
  try {
    const db = await getDB();
    if (!db) return;
    await db.put(STORE_NAME, entry);
  } catch (err) {
    console.warn('IndexedDB put failed:', err);
  }
}

export async function deleteCachedMediaEntry(id: string): Promise<void> {
  try {
    const db = await getDB();
    if (!db) return;
    await db.delete(STORE_NAME, id);
  } catch (err) {
    console.warn('IndexedDB delete failed:', err);
  }
}
