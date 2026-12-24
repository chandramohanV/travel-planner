// The instructions of one stop, grouped by the moment they are needed.
import { Link } from 'react-router';
import { formatDateTime } from '../../../shared/format';
import type { Instruction } from '../../../shared/trip';
import { groupByMoment } from '../../../shared/tripView';
import { MOMENT_LABELS } from './labels';
import { MapButton } from './MapButton';

function InstructionRow({ instruction, editPath }: { instruction: Instruction; editPath: string }) {
  const { text, detail, at, mustKnow, mapUrl } = instruction;
  const notes = [at && formatDateTime(at), detail].filter(Boolean).join('. ');
  return (
    <li className="row">
      <Link className="row__text" to={editPath}>
        <span className="row__title">{text}</span>
        {(mustKnow || notes) && (
          <span className="row__note">
            {mustKnow && <strong className="must-know">Must know. </strong>}
            {notes}
          </span>
        )}
      </Link>
      <MapButton url={mapUrl} place={text} />
    </li>
  );
}

type InstructionListProps = { instructions: Instruction[]; basePath: string };

export function InstructionList({ instructions, basePath }: InstructionListProps) {
  if (instructions.length === 0) {
    return <p className="quiet">Nothing to remember here yet. Add your first instruction.</p>;
  }
  return groupByMoment(instructions).map(({ moment, items }) => (
    <section key={moment}>
      <h2 className="section-heading">{MOMENT_LABELS[moment]}</h2>
      <ul className="list">
        {items.map((item) => (
          <InstructionRow key={item.id} instruction={item} editPath={`${basePath}/instructions/${item.id}`} />
        ))}
      </ul>
    </section>
  ));
}
