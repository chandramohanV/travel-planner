// One dictation at a time with the browser's speech recognition, on computers that have no keyboard mic.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { beginSession, finishDictation, isDictating } from './dictationSession';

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
  const own = useRef<Recognition | null>(null);
  const isShown = useRef(true);
  const deliver = useRef(onSpoken);
  useEffect(() => {
    deliver.current = onSpoken;
  });

  const stop = useCallback(() => own.current?.stop(), []);

  const listen = useCallback(() => {
    const Engine = findRecognition();
    if (!Engine || !isShown.current) return;
    const recognition = new Engine();
    let spoken = '';
    let finish: () => void = () => undefined;
    const done = new Promise<void>((resolve) => (finish = resolve));
    const end = () => {
      if (own.current !== recognition) return;
      own.current = null;
      // In the field before whoever waits for the end, such as a save, goes on.
      flushSync(() => {
        setIsListening(false);
        setInterim('');
        if (spoken) deliver.current(spoken);
      });
      finish();
    };
    recognition.lang = navigator.language;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.onresult = ({ results }) => {
      const heard = Array.from(results);
      const words = (from: typeof heard) => from.map((result) => result[0]?.transcript.trim()).join(' ');
      // Words the browser has not settled yet are kept too, so that stopping loses nothing.
      spoken = words(heard);
      setInterim(words(heard.filter((result) => !result.isFinal)));
    };
    recognition.onerror = ({ error }) => {
      if (error !== 'aborted') setProblem(PROBLEMS[error] ?? OTHER_PROBLEM);
    };
    recognition.onend = end;
    setProblem(null);
    try {
      recognition.start();
    } catch {
      return setProblem(OTHER_PROBLEM);
    }
    own.current = recognition;
    setIsListening(true);
    const giveUp = () => {
      recognition.abort();
      end();
    };
    beginSession({ stop: () => recognition.stop(), giveUp, done });
  }, []);

  /** Another field that is listening is stopped first and keeps its words. */
  const start = useCallback(() => {
    if (isDictating()) void finishDictation().then(listen);
    else listen();
  }, [listen]);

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

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      // Its field is gone, so there is nowhere to put words; the session only has to end.
      const recognition = own.current;
      if (!recognition) return;
      deliver.current = () => undefined;
      recognition.abort();
    };
  }, []);

  return { isListening, interim, problem, toggle: isListening ? stop : start };
}
