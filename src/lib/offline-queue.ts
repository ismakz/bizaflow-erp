/**
 * Offline Write Queue
 *
 * When the user is offline, Firestore's persistentLocalCache already buffers
 * writes and replays them automatically on reconnect.  This module adds an
 * extra safety layer for operations that MUST be retried (e.g. after a hard
 * browser refresh while offline) by persisting them in localStorage.
 *
 * Usage:
 *   import { enqueueWrite, replayQueue } from "@/lib/offline-queue";
 *
 *   // Offline: enqueue
 *   if (!navigator.onLine) {
 *     enqueueWrite({ collection: "payments", data: { ... } });
 *   }
 *
 *   // Back online: replay
 *   window.addEventListener("online", replayQueue);
 */

import { collection, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";

const QUEUE_KEY = "bizaflow_offline_queue";

export interface QueuedWrite {
  id: string;
  collectionPath: string;
  data: Record<string, unknown>;
  enqueuedAt: number;
}

// ─── Persistence helpers ─────────────────────────────────────────────────────

function loadQueue(): QueuedWrite[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedWrite[]) : [];
  } catch {
    return [];
  }
}

function saveQueue(queue: QueuedWrite[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Storage quota exceeded — silently ignore
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/** Add a Firestore write to the persistent offline queue. */
export function enqueueWrite(
  collectionPath: string,
  data: Record<string, unknown>
): void {
  const queue = loadQueue();
  queue.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    collectionPath,
    data,
    enqueuedAt: Date.now(),
  });
  saveQueue(queue);
}

/** Return the number of pending items in the queue. */
export function getPendingCount(): number {
  return loadQueue().length;
}

/**
 * Replay all queued writes against Firestore, then clear the queue.
 * Call this when the `online` event fires (or on app startup).
 */
export async function replayQueue(): Promise<void> {
  if (!db) return;
  const queue = loadQueue();
  if (queue.length === 0) return;

  console.info(`[OfflineQueue] Replaying ${queue.length} queued write(s)…`);

  const failed: QueuedWrite[] = [];

  for (const item of queue) {
    try {
      await addDoc(collection(db, item.collectionPath), {
        ...item.data,
        _offlineQueued: true,
        _enqueuedAt: item.enqueuedAt,
        _syncedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error(`[OfflineQueue] Failed to replay write for ${item.collectionPath}:`, err);
      failed.push(item);
    }
  }

  // Keep only the ones that failed so they can be retried next time
  saveQueue(failed);

  if (failed.length === 0) {
    console.info("[OfflineQueue] All queued writes replayed successfully.");
  } else {
    console.warn(`[OfflineQueue] ${failed.length} write(s) could not be replayed and remain queued.`);
  }
}

/**
 * Hook into the browser's online event to auto-replay on reconnect.
 * Call once at app startup (e.g. in a layout useEffect).
 */
export function initOfflineQueueReplay(): () => void {
  const handler = () => void replayQueue();
  window.addEventListener("online", handler);
  // Also try on startup in case we're already online with a stale queue
  if (navigator.onLine) void replayQueue();
  return () => window.removeEventListener("online", handler);
}
