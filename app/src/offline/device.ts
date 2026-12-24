// What one person keeps on this device: a saved copy, the ticks still to be sent, and a channel to their
// other tabs. The owner and every guest link each have their own, under their own name.
import type { PendingTick } from '../../../shared/tickQueue';
import type { Trip } from '../../../shared/trip';

const VERSION = 1;
const SNAPSHOT = 'snapshot';
const TICKS = 'ticks';
/** Set when a link closes. Nothing is written after it, so no late answer brings the trip back. */
const CLOSED_KEY = 'closed';

export type TabMessage =
  { type: 'ticks' } | { type: 'trip'; trip: Trip } | { type: 'signedOut' } | { type: 'closed' };

export type Device = ReturnType<typeof createDevice>;

export function createDevice(name: string) {
  let connection: Promise<IDBDatabase> | null = null;
  const channel = new BroadcastChannel(name);

  function open(): Promise<IDBDatabase> {
    connection ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(name, VERSION);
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
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => () => T,
  ): Promise<T> {
    const database = await open();
    return new Promise((resolve, reject) => {
      const running = database.transaction([SNAPSHOT, TICKS], mode);
      const result = work(running);
      running.oncomplete = () => resolve(result());
      running.onabort = () => reject(running.error);
    });
  }

  function writeUnlessClosed(write: (transaction: IDBTransaction) => void): Promise<void> {
    return transaction('readwrite', (running) => {
      const closed = running.objectStore(SNAPSHOT).count(CLOSED_KEY);
      closed.onsuccess = () => {
        if (closed.result === 0) write(running);
      };
      return () => undefined;
    });
  }

  function clearBoth(running: IDBTransaction): void {
    running.objectStore(SNAPSHOT).clear();
    running.objectStore(TICKS).clear();
  }

  return {
    name,
    read<T>(key: string): Promise<T | null> {
      return transaction('readonly', (running) => {
        const request = running.objectStore(SNAPSHOT).get(key);
        return () => (request.result as T | undefined) ?? null;
      });
    },
    write(key: string, value: unknown): Promise<void> {
      return writeUnlessClosed((running) => running.objectStore(SNAPSHOT).put(value, key));
    },
    readTicks(): Promise<PendingTick[]> {
      return transaction('readonly', (running) => {
        const request = running.objectStore(TICKS).getAll();
        return () => request.result as PendingTick[];
      });
    },
    saveTick(tick: PendingTick): Promise<void> {
      return writeUnlessClosed((running) => running.objectStore(TICKS).put(tick));
    },
    removeTick(sent: PendingTick): Promise<void> {
      return transaction('readwrite', (running) => {
        const store = running.objectStore(TICKS);
        const request = store.get(sent.instructionId);
        request.onsuccess = () => {
          const held = request.result as PendingTick | undefined;
          if (held?.changedAt === sent.changedAt) store.delete(sent.instructionId);
        };
        return () => undefined;
      });
    },
    clear(): Promise<void> {
      return transaction('readwrite', (running) => {
        clearBoth(running);
        return () => undefined;
      });
    },
    /** Removes everything and remembers only why. */
    close(reason: string): Promise<void> {
      return transaction('readwrite', (running) => {
        clearBoth(running);
        running.objectStore(SNAPSHOT).put(reason, CLOSED_KEY);
        return () => undefined;
      });
    },
    readClosed<T extends string>(): Promise<T | null> {
      return this.read<T>(CLOSED_KEY);
    },
    tellOtherTabs(message: TabMessage): void {
      channel.postMessage(message);
    },
    onOtherTab(listener: (message: TabMessage) => void): () => void {
      const receive = (event: MessageEvent<TabMessage>) => listener(event.data);
      channel.addEventListener('message', receive);
      return () => channel.removeEventListener('message', receive);
    },
  };
}
