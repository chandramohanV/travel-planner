// The instructions of one stop, grouped by the moment they are needed.
import { Link } from 'react-router';
import { useTrips } from '../state/trips';
import { formatDateTime } from '../../../shared/format';
import type { Instruction } from '../../../shared/trip';
import { groupByMoment } from '../../../shared/tripView';
import { MOMENT_LABELS } from './labels';
import { MapButton } from './MapButton';
import { TypedText } from './TypedText';

type RowProps = { instruction: Instruction; tripId: string; editPath: string };

function InstructionRow({ instruction, tripId, editPath }: RowProps) {
  const { setDone } = useTrips();
  const { id, text, detail, at, mustKnow, mapUrl, done } = instruction;
  const hasNotes = mustKnow || at || detail;
  return (
    <li className={done ? 'row row--done' : 'row'}>
      <label className="row__tick">
        <input
          type="checkbox"
          aria-label={`Done: ${text}`}
          checked={done}
          onChange={(event) => setDone(tripId, id, event.target.checked)}
        />
      </label>
      <Link className="row__text" to={editPath}>
        <span className="row__title">
          <TypedText text={text} />
        </span>
        {hasNotes && (
          <span className="row__note">
            {mustKnow && <strong className="must-know">Must know. </strong>}
            {at && `${formatDateTime(at)}${detail ? '. ' : ''}`}
            {detail && <TypedText text={detail} />}
          </span>
        )}
      </Link>
      <MapButton url={mapUrl} place={text} />
    </li>
  );
}

type InstructionListProps = { instructions: Instruction[]; tripId: string; basePath: string };

export function InstructionList({ instructions, tripId, basePath }: InstructionListProps) {
  if (instructions.length === 0) {
    return <p className="quiet">Nothing to remember here yet. Add your first instruction.</p>;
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
