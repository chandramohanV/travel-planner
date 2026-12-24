// Says why something could not be saved. What was typed stays on screen.
import type { ApiError } from '../api/client';
import { Icon } from './Icon';

export function SaveError({ error }: { error: ApiError | null }) {
  return (
    <div role="alert">
      {error && (
        <p className="alert">
          <Icon name="alert" size={20} />
          <span>{error.message}</span>
        </p>
      )}
    </div>
  );
}
