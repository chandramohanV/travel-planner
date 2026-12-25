// Every free-text field of the app: an input or textarea that can also be filled by voice.
import { useCallback, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { dictate, type Dictation } from '../../../shared/dictation';
import { useDictation, useHasMic } from '../state/useDictation';
import { Icon } from './Icon';

type Control = HTMLInputElement | HTMLTextAreaElement;

type SpeechProps = {
  value: string;
  onValue: (value: string) => void;
  /** Names the field in the button: "Dictate detail". */
  speechLabel: string;
  /** `null` when the length is only checked on save, so that neither a paste nor speech is cut short. */
  maxLength: number | null;
  /** For a field that takes only one kind of text. */
  heardAs?: {
    /** What to put in the field for the words heard, or `null` to leave it as it is. */
    read: (heard: string) => string | null;
    refusal: string;
  };
};

const CUT = 'That was too long for this field. The end was left out.';

/** What a field needs to take dictation: its ref, the mic button and what to say about it. */
function useDictatedField(props: SpeechProps, mode: Dictation['mode']) {
  const { value, onValue, speechLabel, maxLength, heardAs } = props;
  const control = useRef<Control | null>(null);
  /** Until the field has had a cursor, words go at the end of it. */
  const hasCursor = useRef(false);
  const nextCursor = useRef<number | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const hasMic = useHasMic();

  const speech = useDictation((heard) => {
    const spoken = heardAs ? heardAs.read(heard) : heard;
    if (spoken === null) return setNote(heardAs?.refusal ?? null);
    const field = control.current;
    if (!field) return;
    const end = field.value.length;
    const result = dictate({
      value: field.value,
      start: hasCursor.current ? (field.selectionStart ?? end) : end,
      end: hasCursor.current ? (field.selectionEnd ?? end) : end,
      spoken,
      mode,
      maxLength: maxLength ?? Number.POSITIVE_INFINITY,
    });
    nextCursor.current = result.cursor;
    setNote(result.isCut ? CUT : null);
    onValue(result.value);
  });

  useLayoutEffect(() => {
    const cursor = nextCursor.current;
    if (cursor === null) return;
    nextCursor.current = null;
    hasCursor.current = true;
    control.current?.setSelectionRange(cursor, cursor);
  }, [value]);

  const attach = useCallback((element: Control | null) => {
    control.current = element;
  }, []);
  const onFocus = useCallback(() => {
    hasCursor.current = true;
  }, []);
  const onMic = () => {
    setNote(null);
    speech.toggle();
  };
  return { attach, onFocus, hasMic, mic: { ...speech, note, label: speechLabel, onMic } };
}

type Mic = ReturnType<typeof useDictatedField>['mic'];

function WithMic({ mic, children }: { mic: Mic; children: ReactNode }) {
  const { isListening, interim, problem, note, label, onMic } = mic;
  return (
    <div className="speech">
      {children}
      <button
        type="button"
        className="speech__mic"
        aria-label={`Dictate ${label}`}
        aria-pressed={isListening}
        onClick={onMic}
      >
        <Icon name="mic" />
      </button>
      <p className="speech__status" role="status">
        {isListening && (
          <>
            <strong>Listening</strong> {interim}
          </>
        )}
        {problem}
        {note}
      </p>
    </div>
  );
}

type SpeechInputProps = SpeechProps &
  Omit<ComponentProps<'input'>, keyof SpeechProps | 'onChange' | 'ref'> & {
    /** For a field that holds one thing, such as a search: new words take the place of the old. */
    replaces?: boolean;
  };

export function SpeechInput(props: SpeechInputProps) {
  const { value, onValue, speechLabel, maxLength, heardAs, replaces, ...rest } = props;
  const shared = { value, onValue, speechLabel, maxLength, heardAs };
  const { attach, onFocus, hasMic, mic } = useDictatedField(shared, replaces ? 'replace' : 'insert');
  const input = (
    <input
      type="text"
      {...rest}
      ref={attach}
      value={value}
      maxLength={maxLength ?? undefined}
      onFocus={onFocus}
      onChange={(event) => onValue(event.target.value)}
    />
  );
  return hasMic ? <WithMic mic={mic}>{input}</WithMic> : input;
}

type SpeechTextareaProps = SpeechProps &
  Omit<ComponentProps<'textarea'>, keyof SpeechProps | 'onChange' | 'ref'>;

export function SpeechTextarea(props: SpeechTextareaProps) {
  const { value, onValue, speechLabel, maxLength, heardAs, ...rest } = props;
  const { attach, onFocus, hasMic, mic } = useDictatedField(
    { value, onValue, speechLabel, maxLength, heardAs },
    'lines',
  );
  const textarea = (
    <textarea
      {...rest}
      ref={attach}
      value={value}
      maxLength={maxLength ?? undefined}
      onFocus={onFocus}
      onChange={(event) => onValue(event.target.value)}
    />
  );
  return hasMic ? <WithMic mic={mic}>{textarea}</WithMic> : textarea;
}
