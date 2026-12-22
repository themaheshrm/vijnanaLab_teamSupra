import { useCallback, useEffect, useState } from 'react';

export type Lang = 'en' | 'hi' | 'kn';

export const LANGS: { id: Lang; label: string; native: string }[] = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'hi', label: 'Hindi', native: 'हिन्दी' },
  { id: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
];

/**
 * Interface labels for the lab screen. Lab content itself (theory, procedure) is English-only
 * in constants.ts today. Hindi and Kannada strings need review by a native-speaking teacher.
 */
const STRINGS = {
  prepare: { en: 'Prepare', hi: 'तैयारी', kn: 'ಸಿದ್ಧತೆ' },
  experiment: { en: 'Experiment', hi: 'प्रयोग', kn: 'ಪ್ರಯೋಗ' },
  check: { en: 'Check', hi: 'जाँच', kn: 'ಪರಿಶೀಲನೆ' },
  submit: { en: 'Submit', hi: 'जमा करें', kn: 'ಸಲ್ಲಿಸಿ' },
  currentStep: { en: 'Current step', hi: 'वर्तमान चरण', kn: 'ಪ್ರಸ್ತುತ ಹಂತ' },
  recordReading: { en: 'Record reading', hi: 'रीडिंग दर्ज करें', kn: 'ಅಳತೆ ದಾಖಲಿಸಿ' },
  addDrop: { en: 'Add one drop', hi: 'एक बूँद डालें', kn: 'ಒಂದು ಹನಿ ಸೇರಿಸಿ' },
  buretteReading: { en: 'Burette reading', hi: 'ब्यूरेट रीडिंग', kn: 'ಬ್ಯೂರೆಟ್ ಅಳತೆ' },
  observations: { en: 'Observations', hi: 'प्रेक्षण', kn: 'ವೀಕ್ಷಣೆಗಳು' },
  stopcock: { en: 'Stopcock', hi: 'स्टॉपकॉक', kn: 'ಸ್ಟಾಪ್‌ಕಾಕ್' },
  closed: { en: 'Closed', hi: 'बंद', kn: 'ಮುಚ್ಚಿದೆ' },
  dropwise: { en: 'Dropwise', hi: 'बूँद-बूँद', kn: 'ಹನಿ ಹನಿಯಾಗಿ' },
  fast: { en: 'Fast stream', hi: 'तेज़ धार', kn: 'ವೇಗದ ಹರಿವು' },
  newTrial: { en: 'New trial', hi: 'नया परीक्षण', kn: 'ಹೊಸ ಪ್ರಯತ್ನ' },
  undoReading: { en: 'Undo last reading', hi: 'अंतिम रीडिंग हटाएँ', kn: 'ಕೊನೆಯ ಅಳತೆ ರದ್ದುಮಾಡಿ' },
  language: { en: 'Language', hi: 'भाषा', kn: 'ಭಾಷೆ' },
} as const;

export type StringKey = keyof typeof STRINGS;

const KEY = 'lang';
const listeners = new Set<(l: Lang) => void>();

const readLang = (): Lang => {
  const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
  return v === 'hi' || v === 'kn' ? v : 'en';
};

/** Shared interface language, saved between visits. */
export function useLang() {
  const [lang, setLangState] = useState<Lang>(readLang);

  useEffect(() => {
    const l = (next: Lang) => setLangState(next);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(KEY, next);
    listeners.forEach((fn) => fn(next));
  }, []);

  const t = useCallback((key: StringKey) => STRINGS[key][lang], [lang]);

  return { lang, setLang, t };
}
