// The saved lists: reusable sets of instructions.
import { Link } from 'react-router';
import { plural } from '../../../shared/format';
import { api } from '../api/endpoints';
import { BottomBar } from '../components/BottomBar';
import { DeleteButton } from '../components/DeleteButton';
import { BackLink, Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { useLists } from '../state/useLists';

export function ListsScreen() {
  const { lists, error, load } = useLists();
  return (
    <Page title="Saved lists" header={<BackLink to="/" label="Trips" />} footer={<BottomBar />}>
      <PageTitle>Saved lists</PageTitle>
      <SaveError error={error} />
      {lists?.length === 0 && (
        <p className="quiet">No lists yet. Open a stop and save its instructions as a list.</p>
      )}
      <ul className="list">
        {lists?.map((list) => (
          <li key={list.id} className="share-row">
            <Link className="row__text" to={`/lists/${list.id}`}>
              <span className="row__title">{list.name}</span>
              <span className="row__note">{plural(list.items.length, 'instruction')}</span>
            </Link>
            <DeleteButton
              label="Delete"
              accessibleName={`Delete ${list.name}`}
              title={`Delete ${list.name}?`}
              message="Instructions already added to trips stay where they are."
              remove={() => api.deleteList(list.id)}
              onRemoved={() => void load()}
            />
          </li>
        ))}
      </ul>
    </Page>
  );
}
