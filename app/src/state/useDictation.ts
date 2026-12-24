// One dictation at a time with the browser's speech recognition, on computers that have no keyboard mic.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

type SpeechResults = ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;

/** The part of the Web Speech API the app uses; TypeScript does not declare it. */
export type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: SpeechResults }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type SpeechWindow = {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

/** A phone's keyboard has its own microphone. */
const DESKTOP = '(hover: hover) and (pointer: fine)';
const NO_PERMISSION =
  'The microphone is blocked. Allow it for this site in your browser settings, then try again.';
const PROBLEMS: Record<string, string> = {
  'not-allowed': NO_PERMISSION,
  'service-not-allowed': NO_PERMISSION,
  'no-speech': 'No speech was heard. Try again.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech needs a connection. Check yours and try again.',
};
const OTHER_PROBLEM = 'Speech did not work. Try again or type instead.';

function findRecognition() {
  const speech = window as unknown as SpeechWindow;
  return speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
}

function subscribe(listener: () => void) {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

export function useHasMic(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DESKTOP).matches && findRecognition() !== undefined,
  );
}

export function useDictation(onSpoken: (words: string) => void) {
  const [isListening, setIsListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const active = useRef<Recognition | null>(null);
  const deliver = useRef(onSpoken);
  useEffect(() => {
    deliver.current = onSpoken;
  });

  const stop = useCallback(() => active.current?.stop(), []);

  const start = useCallback(() => {
    const Engine = findRecognition();
    if (!Engine) return;
    const recognition = new Engine();
    let spoken = '';
    recognition.lang = navigator.language;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = ({ results }) => {
      const heard = Array.from(results);
      const words = (isFinal: boolean) =>
        heard
          .filter((result) => result.isFinal === isFinal)
          .map((result) => result[0]?.transcript.trim())
          .join(' ');
      spoken = words(true);
      setInterim(words(false));
    };
    recognition.onerror = ({ error }) => {
      if (error !== 'aborted') setProblem(PROBLEMS[error] ?? OTHER_PROBLEM);
    };
    recognition.onend = () => {
      active.current = null;
      setIsListening(false);
      setInterim('');
      if (spoken) deliver.current(spoken);
    };
    setProblem(null);
    try {
      recognition.start();
    } catch {
      return setProblem(OTHER_PROBLEM);
    }
    active.current = recognition;
    setIsListening(true);
  }, []);

  useEffect(() => {
    if (!isListening) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      stop();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isListening, stop]);

  useEffect(
    () => () => {
      const recognition = active.current;
      if (!recognition) return;
      recognition.onend = null;
      recognition.abort();
    },
    [],
  );

  return { isListening, interim, problem, toggle: isListening ? stop : start };
}
