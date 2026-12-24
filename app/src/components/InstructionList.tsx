// The instructions of one stop, grouped by the moment they are needed.
import { Link } from 'react-router';
import { useTrips } from '../state/trips';
import { formatDateTime } from '../../../shared/format';
import type { Instruction } from '../../../shared/trip';
import { groupByMoment } from '../../../shared/tripView';
import { AttachmentLink } from './Attachments';
import { Icon } from './Icon';
import { MOMENT_LABELS } from './labels';
import { MapButton } from './MapButton';
import { TypedText } from './TypedText';

type RowProps = { instruction: Instruction; tripId: string; editPath: string };

function InstructionRow({ instruction, tripId, editPath }: RowProps) {
  const { access, setDone } = useTrips();
  const { id, text, detail, at, mustKnow, mapUrl, done, addedBy, isMine } = instruction;
  const attachments = instruction.attachments ?? [];
  const hasReminder = (instruction.reminder?.kind ?? 'none') !== 'none';
  const author = addedBy && `Added by ${isMine ? 'you' : addedBy}`;
  const hasNotes = mustKnow || at || detail || author;
  const canEdit = access !== 'view';
  const content = (
    <>
      <span className="row__title">
        <TypedText text={text} />
      </span>
      {hasNotes && (
        <span className="row__note">
          {mustKnow && <strong className="must-know">Must know. </strong>}
          {at && `${formatDateTime(at)}${detail || author ? '. ' : ''}`}
          {detail && <TypedText text={detail} />}
          {detail && author && !detail.includes('\n') && '. '}
          {author}
        </span>
      )}
    </>
  );
  return (
    <li className={done ? 'row row--done' : 'row'}>
      {canEdit && (
        <label className="row__tick">
          <input
            type="checkbox"
            aria-label={`Done: ${text}`}
            checked={done}
            onChange={(event) => setDone(tripId, id, event.target.checked)}
          />
        </label>
      )}
      <div className="row__body">
        {canEdit ? (
          <Link className="row__text" to={editPath}>
            {content}
          </Link>
        ) : (
          <div className="row__text">
            {done && <span className="visually-hidden">Done: </span>}
            {content}
          </div>
        )}
        {(attachments.length > 0 || hasReminder) && (
          <div className="row__extras">
            {hasReminder && (
              <span className="row__chip">
                <Icon name="clock" size={16} />
                <span>Reminder set</span>
              </span>
            )}
            {attachments.map((attachment) => (
              <AttachmentLink key={attachment.id} tripId={tripId} attachment={attachment} />
            ))}
          </div>
        )}
      </div>
      <MapButton url={mapUrl} place={text} />
    </li>
  );
}

type InstructionListProps = { instructions: Instruction[]; tripId: string; basePath: string };

export function InstructionList({ instructions, tripId, basePath }: InstructionListProps) {
  const canEdit = useTrips().access !== 'view';
  if (instructions.length === 0) {
    const invitation = canEdit ? ' Add your first instruction.' : '';
    return <p className="quiet">Nothing to remember here yet.{invitation}</p>;
  }
  return groupByMoment(instructions).map(({ moment, items }) => (
    <section key={moment}>
      <h2 className="section-heading">{MOMENT_LABELS[moment]}</h2>
      <ul className="list">
        {items.map((item) => (
          <InstructionRow
            key={item.id}
            instruction={item}
            tripId={tripId}
            editPath={`${basePath}/instructions/${item.id}`}
          />
        ))}
      </ul>
    </section>
  ));
}
