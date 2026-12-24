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
  maxLength: number;
};

const CUT = 'That was too long for this field. The end was left out.';

/** What a field needs to take dictation: its ref, the mic button and what to say about it. */
function useDictatedField({ value, onValue, speechLabel, maxLength }: SpeechProps, mode: Dictation['mode']) {
  const control = useRef<Control | null>(null);
  /** Until the field has had a cursor, words go at the end of it. */
  const hasCursor = useRef(false);
  const nextCursor = useRef<number | null>(null);
  const [isCut, setIsCut] = useState(false);
  const hasMic = useHasMic();

  const speech = useDictation((spoken) => {
    const field = control.current;
    if (!field) return;
    const end = field.value.length;
    const result = dictate({
      value: field.value,
      start: hasCursor.current ? (field.selectionStart ?? end) : end,
      end: hasCursor.current ? (field.selectionEnd ?? end) : end,
      spoken,
      mode,
      maxLength,
    });
    nextCursor.current = result.cursor;
    setIsCut(result.isCut);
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
    setIsCut(false);
    speech.toggle();
  };
  return { attach, onFocus, hasMic, mic: { ...speech, isCut, label: speechLabel, onMic } };
}

type Mic = ReturnType<typeof useDictatedField>['mic'];

function WithMic({ mic, children }: { mic: Mic; children: ReactNode }) {
  const { isListening, interim, problem, isCut, label, onMic } = mic;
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
        {isCut && CUT}
      </p>
    </div>
  );
}

type SpeechInputProps = SpeechProps &
  Omit<ComponentProps<'input'>, keyof SpeechProps | 'onChange' | 'ref'> & {
    /** A search box replaces what it holds. */
    replaces?: boolean;
  };

export function SpeechInput({ value, onValue, speechLabel, maxLength, replaces, ...rest }: SpeechInputProps) {
  const shared = { value, onValue, speechLabel, maxLength };
  const { attach, onFocus, hasMic, mic } = useDictatedField(shared, replaces ? 'replace' : 'insert');
  const input = (
    <input
      type="text"
      {...rest}
      ref={attach}
      value={value}
      maxLength={maxLength}
      onFocus={onFocus}
      onChange={(event) => onValue(event.target.value)}
    />
  );
  return hasMic ? <WithMic mic={mic}>{input}</WithMic> : input;
}

type SpeechTextareaProps = SpeechProps &
  Omit<ComponentProps<'textarea'>, keyof SpeechProps | 'onChange' | 'ref'>;

export function SpeechTextarea({ value, onValue, speechLabel, maxLength, ...rest }: SpeechTextareaProps) {
  const { attach, onFocus, hasMic, mic } = useDictatedField(
    { value, onValue, speechLabel, maxLength },
    'lines',
  );
  const textarea = (
    <textarea
      {...rest}
      ref={attach}
      value={value}
      maxLength={maxLength}
      onFocus={onFocus}
      onChange={(event) => onValue(event.target.value)}
    />
  );
  return hasMic ? <WithMic mic={mic}>{textarea}</WithMic> : textarea;
}
