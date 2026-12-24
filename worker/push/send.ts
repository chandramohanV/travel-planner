// Sends a push without a payload: the service worker then asks what is due.
import { REMINDER_WINDOW_MS } from '../../shared/reminders';
import type { Dependencies } from '../env';

const TIMEOUT_MS = 5000;
/** The push services of the common browsers. Anything else is refused, so the Worker cannot be aimed. */
const PUSH_HOSTS = new Set(['fcm.googleapis.com', 'web.push.apple.com']);
const PUSH_HOST_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];

export function isPushEndpoint(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, port, username, password } = new URL(value);
  if (protocol !== 'https:' || port || username || password) return false;
  return PUSH_HOSTS.has(hostname) || PUSH_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix));
}

/** `gone`: forget the subscription. `retry`: the service may work later. */
export type PushOutcome = 'sent' | 'gone' | 'retry' | 'refused';

function outcomeOf(status: number): PushOutcome {
  if (status >= 200 && status < 300) return 'sent';
  if (status === 404 || status === 410) return 'gone';
  return status === 429 || status >= 500 ? 'retry' : 'refused';
}

/** `authorize` gives the VAPID header for the origin of a push service. */
export async function sendPush(
  endpoint: string,
  authorize: (audience: string) => Promise<string>,
  fetch: Dependencies['fetch'],
): Promise<PushOutcome> {
  try {
    const authorization = await authorize(new URL(endpoint).origin);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: authorization, TTL: String(REMINDER_WINDOW_MS / 1000), Urgency: 'high' },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const outcome = outcomeOf(response.status);
    if (outcome === 'refused') console.warn(`A push service answered ${response.status}`);
    return outcome;
  } catch (error) {
    // Only the kind of error: its message can contain the endpoint.
    console.warn('A push could not be sent', error instanceof Error ? error.name : 'unknown error');
    return 'retry';
  }
}
