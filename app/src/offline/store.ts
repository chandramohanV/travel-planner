// What is kept on this device: the last trips the server sent, and the ticks still to be sent.
import type { PendingTick } from '../../../shared/tickQueue';
import type { Trip } from '../../../shared/trip';

const DATABASE = 'travel-planner';
const VERSION = 1;
const SNAPSHOT = 'snapshot';
const TICKS = 'ticks';
const TRIPS_KEY = 'trips';

let connection: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SNAPSHOT);
      request.result.createObjectStore(TICKS, { keyPath: 'instructionId' });
    };
    request.onsuccess = () => {
      const database = request.result;
      // The browser closes a connection when storage is cleared or another version of the app needs it.
      const forget = () => {
        connection = null;
      };
      database.onclose = forget;
      database.onversionchange = () => {
        database.close();
        forget();
      };
      resolve(database);
    };
    request.onerror = () => {
      connection = null;
      reject(request.error);
    };
  });
  return connection;
}

/** Resolves only once the transaction has committed, so "saved" means saved. */
async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => () => T,
): Promise<T> {
  const database = await open();
  return new Promise((resolve, reject) => {
    const running = database.transaction(stores, mode);
    const result = work(running);
    running.oncomplete = () => resolve(result());
    running.onabort = () => reject(running.error);
  });
}

export function readSavedTrips(): Promise<Trip[] | null> {
  return transaction([SNAPSHOT], 'readonly', (running) => {
    const request = running.objectStore(SNAPSHOT).get(TRIPS_KEY);
    return () => (request.result as Trip[] | undefined) ?? null;
  });
}

export function saveTrips(trips: Trip[]): Promise<void> {
  return transaction([SNAPSHOT], 'readwrite', (running) => {
    running.objectStore(SNAPSHOT).put(trips, TRIPS_KEY);
    return () => undefined;
  });
}

export function readTicks(): Promise<PendingTick[]> {
  return transaction([TICKS], 'readonly', (running) => {
    const request = running.objectStore(TICKS).getAll();
    return () => request.result as PendingTick[];
  });
}

export function saveTick(tick: PendingTick): Promise<void> {
  return transaction([TICKS], 'readwrite', (running) => {
    running.objectStore(TICKS).put(tick);
    return () => undefined;
  });
}

export function removeTick(sent: PendingTick): Promise<void> {
  return transaction([TICKS], 'readwrite', (running) => {
    const store = running.objectStore(TICKS);
    const request = store.get(sent.instructionId);
    request.onsuccess = () => {
      const held = request.result as PendingTick | undefined;
      if (held?.changedAt === sent.changedAt) store.delete(sent.instructionId);
    };
    return () => undefined;
  });
}

export function clearDevice(): Promise<void> {
  return transaction([SNAPSHOT, TICKS], 'readwrite', (running) => {
    running.objectStore(SNAPSHOT).clear();
    running.objectStore(TICKS).clear();
    return () => undefined;
  });
}
