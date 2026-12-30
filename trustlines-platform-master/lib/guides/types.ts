// Page user guides (GM 2026-12-30): every page has a short guide — what it is for, how to use it,
// where its data comes from — in English and Turkish. Shown from the top bar's "Guide" button
// (components/platform/shell/PageGuide.tsx). Keep guides free of money the page's viewers may not
// see (PF, vendor prices, cost, margin) on pages the T-Lines side opens.

export type GuideLang = 'en' | 'tr';

/** One sentence in both languages. */
export interface L {
  en: string;
  tr: string;
}

export interface PageGuide {
  title: L;
  /** What the page is for, one or two sentences. */
  purpose: L;
  /** How to use it, in order. */
  steps: L[];
  /** Where the data comes from. */
  data: L[];
  tips?: L[];
}

export const t = (en: string, tr: string): L => ({ en, tr });

/** Route pattern (as in app/(platform), e.g. "/projects/[id]/delivery") → its guide. */
export type GuideMap = Record<string, PageGuide>;
