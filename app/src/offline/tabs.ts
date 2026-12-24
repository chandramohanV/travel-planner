// Tells the other open tabs what changed here, so none of them shows or saves something outdated.
import type { Trip } from '../../../shared/trip';

export type TabMessage = { type: 'ticks' } | { type: 'trip'; trip: Trip } | { type: 'signedOut' };

const channel = new BroadcastChannel('travel-planner');

export function tellOtherTabs(message: TabMessage): void {
  channel.postMessage(message);
}

export function onOtherTab(listener: (message: TabMessage) => void): () => void {
  const receive = (event: MessageEvent<TabMessage>) => listener(event.data);
  channel.addEventListener('message', receive);
  return () => channel.removeEventListener('message', receive);
}
