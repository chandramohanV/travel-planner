// Who can open a trip: the links there are, stopping one, and making a new one.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SpeechInput } from '../components/SpeechField';
import { lastDay } from '../../../shared/dates';
import { formatWeekday } from '../../../shared/format';
import { guestLinkUrl } from '../../../shared/guestLink';
import {
  closesAt,
  MAX_GUEST_NAME_LENGTH,
  newShareLinkSchema,
  type CreatedShareLink,
  type ShareLink,
  type ShareRole,
} from '../../../shared/share';
import type { Trip } from '../../../shared/trip';
import { api } from '../api/endpoints';
import { ActionBar } from '../components/BottomBar';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { DeleteButton } from '../components/DeleteButton';
import { Field } from '../components/Field';
import { Icon } from '../components/Icon';
import { NewLink } from '../components/NewLink';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { useNow } from '../state/useDevice';
import { useSave } from '../state/useSave';
import { useShareLinks } from '../state/useShareLinks';

const ROLE_LABELS: Record<ShareRole, string> = { view: 'Can view', edit: 'Can edit' };
const FORM_ID = 'new-share-link';

function LinkRow({ link, onStopped }: { link: ShareLink; onStopped: () => void }) {
  const { id, tripId, guestName, role, status } = link;
  return (
    <li className="share-row">
      <span>
        <span className="row__title">{guestName}</span>
        <span className="row__note">
          {status === 'ended' ? 'Closed. Make a new link to share again.' : ROLE_LABELS[role]}
        </span>
      </span>
      {status === 'open' && (
        <DeleteButton
          label="Stop sharing"
          accessibleName={`Stop sharing with ${guestName}`}
          title={`Stop sharing with ${guestName}?`}
          message="Their link stops working at once. What they added stays in your trip."
          remove={() => api.stopSharing(tripId, id)}
          onRemoved={onStopped}
        />
      )}
    </li>
  );
}

type NewLinkFormProps = { tripId: string; onCreated: (created: CreatedShareLink) => void };

function useNewLinkForm({ tripId, onCreated }: NewLinkFormProps) {
  const [guestName, setGuestName] = useState('');
  const [role, setRole] = useState<ShareRole>('view');
  const [nameError, setNameError] = useState<string>();
  const { busy, error, save } = useSave();

  function submit(event: FormEvent) {
    event.preventDefault();
    const input = newShareLinkSchema.safeParse({ guestName, role });
    setNameError(input.error?.issues[0]?.message);
    if (!input.success) return;
    void save(
      () => api.createShareLink(tripId, input.data),
      (created) => {
        setGuestName('');
        onCreated(created);
      },
    );
  }

  return { guestName, setGuestName, role, setRole, nameError, busy, error, submit };
}

/** Says who was stopped and takes focus to the list, as the button that was pressed is gone with its row. */
function useStoppedNotice() {
  const [stopped, setStopped] = useState<ShareLink | null>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (stopped) listHeading.current?.focus();
  }, [stopped]);
  const notice = stopped ? `Stopped sharing with ${stopped.guestName}` : '';
  return { notice, listHeading, announceStopped: setStopped };
}

export function ShareScreen({ trip }: { trip: Trip }) {
  const { links, error, load, forget } = useShareLinks(trip.id);
  /** Each stays until its "Done": it is the only chance to copy it. */
  const [created, setCreated] = useState<CreatedShareLink[]>([]);
  const { notice, listHeading, announceStopped } = useStoppedNotice();
  const form = useNewLinkForm({
    tripId: trip.id,
    onCreated: (link) => {
      setCreated((current) => [link, ...current]);
      void load();
    },
  });
  const hasEnded = useNow().getTime() >= closesAt(trip).getTime();
  const until = formatWeekday(lastDay(trip.startDate, trip.stops));
  const listed = links?.filter((link) => link.status !== 'stopped') ?? [];

  const hide = (linkId: string) => setCreated((current) => current.filter(({ link }) => link.id !== linkId));

  function stopped(link: ShareLink) {
    hide(link.id);
    forget(link.id);
    announceStopped(link);
    void load();
  }

  return (
    <Page
      title={`Share ${trip.name}`}
      header={<BackLink to={`/trips/${trip.id}`} label={trip.name} />}
      footer={
        !hasEnded && (
          <ActionBar>
            <SaveError error={form.error} />
            <button type="submit" form={FORM_ID} className="button" disabled={form.busy}>
              Create link
            </button>
          </ActionBar>
        )
      }
    >
      <div>
        <PageTitle>Share this trip</PageTitle>
        <p className="subtitle">Guests see everything in {trip.name}, and none of your other trips.</p>
      </div>
      <div className="closing">
        <Icon name="lock" />
        {hasEnded ? (
          <p className="row__title">This trip has ended, so it cannot be shared.</p>
        ) : (
          <p>
            <span className="row__title">All links close at the end of {until}</span>
            <span className="closing__note">When the trip ends</span>
          </p>
        )}
      </div>
      {created.map(({ link, token }) => (
        <NewLink
          key={link.id}
          guestName={link.guestName}
          url={guestLinkUrl(window.location.origin, token)}
          until={until}
          tripName={trip.name}
          onDone={() => hide(link.id)}
        />
      ))}
      <section>
        <h2 className="section-heading" tabIndex={-1} ref={listHeading}>
          Who has a link
        </h2>
        <p role="status" className="quiet">
          {notice}
        </p>
        <SaveError error={error} />
        {links && listed.length === 0 && <p className="quiet share-empty">Nobody yet.</p>}
        <ul className="list">
          {listed.map((link) => (
            <LinkRow key={link.id} link={link} onStopped={() => stopped(link)} />
          ))}
        </ul>
      </section>
      {!hasEnded && (
        <form id={FORM_ID} className="form" onSubmit={form.submit} noValidate>
          <h2 className="section-heading">Share with someone else</h2>
          <Field label="Their name" error={form.nameError}>
            {(props) => (
              <SpeechInput
                {...props}
                type="text"
                autoComplete="off"
                maxLength={MAX_GUEST_NAME_LENGTH}
                value={form.guestName}
                speechLabel="their name"
                onValue={form.setGuestName}
              />
            )}
          </Field>
          <ChoiceGroup
            legend="What can they do?"
            choices={ROLE_LABELS}
            value={form.role}
            onChange={form.setRole}
          />
        </form>
      )}
    </Page>
  );
}
