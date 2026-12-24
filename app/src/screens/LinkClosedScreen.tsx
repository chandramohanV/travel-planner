// What is left of a link that no longer opens. It says nothing about the trip.
import { Icon } from '../components/Icon';
import { Page } from '../components/Page';
import type { ClosedReason } from '../guest/identity';

const WORDS: Record<ClosedReason, { title: string; detail: string }> = {
  ended: {
    title: 'This trip has ended',
    detail: 'The link has closed, so the trip can no longer be opened here.',
  },
  gone: { title: 'This link no longer works', detail: 'The trip can no longer be opened with it.' },
};

export function LinkClosedScreen({ reason }: { reason: ClosedReason }) {
  const { title, detail } = WORDS[reason];
  return (
    <Page title={title}>
      <div className="closed">
        <Icon name="lock" size={48} />
        <h1 className="closed__title" tabIndex={-1}>
          {title}
        </h1>
        <p>{detail}</p>
        <p className="quiet">Need something from it? Ask the person who shared it with you.</p>
      </div>
    </Page>
  );
}
