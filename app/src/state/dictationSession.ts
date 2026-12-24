// The one dictation that can run at a time in the whole app, and how to bring it to an end.

/** If the browser never reports the end, the words heard so far are taken after this long. */
const END_LIMIT_MS = 3000;

export type Session = { stop: () => void; giveUp: () => void; done: Promise<void> };

let current: Session | null = null;

export function isDictating(): boolean {
  return current !== null;
}

export function beginSession(session: Session): void {
  current = session;
  void session.done.then(() => {
    if (current === session) current = null;
  });
}

/** Stops listening and resolves once the words are in their field. */
export function finishDictation(): Promise<void> {
  const session = current;
  if (!session) return Promise.resolve();
  const limit = setTimeout(session.giveUp, END_LIMIT_MS);
  session.stop();
  return session.done.then(() => clearTimeout(limit));
}

/** A form sent while words are still being heard waits for them, then is sent again. */
document.addEventListener(
  'submit',
  (event) => {
    const form = event.target;
    if (!current || !(form instanceof HTMLFormElement)) return;
    event.preventDefault();
    event.stopPropagation();
    const { submitter } = event as SubmitEvent;
    void finishDictation().then(() => form.requestSubmit(submitter));
  },
  true,
);
