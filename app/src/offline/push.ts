// Turning push notifications for reminders on and off on this device.
import { api } from '../api/endpoints';

export type PushState = 'unsupported' | 'needsInstall' | 'blocked' | 'off' | 'on';
export type PushStatus = { state: PushState; problem?: string };

const READY_LIMIT_MS = 5000;

/** On an iPhone or iPad, only an app on the home screen can receive notifications. */
function isAppleTouchBrowser(): boolean {
  const isApple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  return isApple && !window.matchMedia('(display-mode: standalone)').matches;
}

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return undefined;
  }
  // On a first visit the service worker is still being installed.
  const tooLate = new Promise<undefined>((resolve) => setTimeout(resolve, READY_LIMIT_MS));
  return Promise.race([navigator.serviceWorker.ready, tooLate]);
}

async function subscription(): Promise<PushSubscription | null> {
  return (await (await registration())?.pushManager.getSubscription()) ?? null;
}

/** Tells the server about a subscription; one it refuses is given up again. */
async function register(created: PushSubscription): Promise<PushStatus> {
  const stored = await api.subscribe(created.toJSON());
  if (stored.ok) return { state: 'on' };
  // Without a connection nothing was refused, and the server may well have it already.
  if (stored.error.code === 'unreachable') return { state: 'on', problem: stored.error.message };
  await created.unsubscribe();
  return { state: 'off', problem: stored.error.message };
}

export async function readPushState(): Promise<PushStatus> {
  if (isAppleTouchBrowser()) return { state: 'needsInstall' };
  const worker = await registration();
  if (!worker) return { state: 'unsupported' };
  if (Notification.permission === 'denied') return { state: 'blocked' };
  const held = await worker.pushManager.getSubscription();
  if (!held || Notification.permission !== 'granted') return { state: 'off' };
  // The server drops subscriptions that stop working, so it is told again about one that is here.
  return register(held);
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const binary = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** Call straight from a tap: browsers only then ask for permission. */
export async function turnPushOn(publicKey: string): Promise<PushStatus> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { state: permission === 'denied' ? 'blocked' : 'off' };
  try {
    const worker = await navigator.serviceWorker.ready;
    const created = await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(publicKey),
    });
    const status = await register(created);
    if (status.state === 'on' && status.problem) {
      await created.unsubscribe();
      return { state: 'off', problem: status.problem };
    }
    return status;
  } catch {
    return {
      state: 'off',
      problem: 'Reminders could not be turned on. Check your connection and try again.',
    };
  }
}

export async function turnPushOff(): Promise<void> {
  const held = await subscription();
  if (!held) return;
  await api.unsubscribe(held.endpoint);
  await held.unsubscribe();
}

/** For signing out: the server drops the subscription when it next fails. */
export async function forgetPush(): Promise<void> {
  await (await subscription())?.unsubscribe();
}
