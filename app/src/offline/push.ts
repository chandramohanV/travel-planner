// Turning push notifications for reminders on and off on this device.
import { api } from '../api/endpoints';

export type PushState = 'unsupported' | 'needsInstall' | 'blocked' | 'off' | 'on';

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
  return navigator.serviceWorker.getRegistration();
}

async function subscription(): Promise<PushSubscription | null> {
  return (await (await registration())?.pushManager.getSubscription()) ?? null;
}

export async function readPushState(): Promise<PushState> {
  if (isAppleTouchBrowser()) return 'needsInstall';
  if (!(await registration())) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const held = await subscription();
  if (!held || Notification.permission !== 'granted') return 'off';
  // The server drops subscriptions that stop working, so it is told again about one that is here.
  await api.subscribe(held.toJSON());
  return 'on';
}

function decodeKey(key: string): Uint8Array<ArrayBuffer> {
  const binary = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/** Call straight from a tap: browsers only then ask for permission. */
export async function turnPushOn(publicKey: string): Promise<{ state: PushState; problem?: string }> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { state: permission === 'denied' ? 'blocked' : 'off' };
  try {
    const worker = await navigator.serviceWorker.ready;
    const created = await worker.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeKey(publicKey),
    });
    const stored = await api.subscribe(created.toJSON());
    if (stored.ok) return { state: 'on' };
    await created.unsubscribe();
    return { state: 'off', problem: stored.error.message };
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
