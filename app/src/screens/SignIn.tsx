// The owner's sign-in with the passcode.
import { useState, type FormEvent } from 'react';
import { api } from '../api/endpoints';
import { Field } from '../components/Field';
import { Page, PageTitle } from '../components/Page';
import { SaveError } from '../components/SaveError';
import { useSave } from '../state/useSave';

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [passcode, setPasscode] = useState('');
  const { busy, error, save } = useSave();

  function submit(event: FormEvent) {
    event.preventDefault();
    void save(() => api.signIn(passcode), onSignedIn);
  }

  return (
    <Page title="Sign in">
      <PageTitle>Travel planner</PageTitle>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Passcode">
          {(props) => (
            <input
              {...props}
              type="password"
              autoComplete="current-password"
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
            />
          )}
        </Field>
        <SaveError error={error} />
        <button type="submit" className="button" disabled={busy}>
          Sign in
        </button>
      </form>
    </Page>
  );
}
