// The yellow station signboard that stands for a destination.
import type { ReactNode } from 'react';

export type BoardSize = 'only' | 'page' | 'route';

type BoardProps = { name: string; detail: string; size: BoardSize; heading: 'h1' | 'h2' | 'span' };

export function DestinationBoard({ name, detail, size, heading: Heading }: BoardProps): ReactNode {
  return (
    <span className={`board board--${size}`}>
      <Heading className="board__name" tabIndex={Heading === 'h1' ? -1 : undefined}>
        {name}
      </Heading>
      <span className="board__detail">{detail}</span>
    </span>
  );
}
