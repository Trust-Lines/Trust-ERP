'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { BookOpen, Database, Lightbulb, ListChecks, Target } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { findGuide, type GuideLang, type L } from '@/lib/guides';

// Top bar "Guide" button: the current page's user guide (lib/guides) in English or Turkish.
// The chosen language is remembered in this browser.
const LANG_KEY = 'erp-guide-lang';

const HEADINGS: Record<'purpose' | 'steps' | 'data' | 'tips', L> = {
  purpose: { en: 'What this page is for', tr: 'Bu sayfa ne işe yarar' },
  steps: { en: 'How to use it', tr: 'Nasıl kullanılır' },
  data: { en: 'Where the data comes from', tr: 'Veri nereden gelir' },
  tips: { en: 'Good to know', tr: 'Bilmekte fayda var' },
};

function initialLang(): GuideLang {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'en' || saved === 'tr') return saved;
  } catch { /* storage blocked */ }
  return navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

function Section({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-2 text-[12px] font-semibold uppercase tracking-wide text-primary-400 dark:text-primary-200">
        <span className="[&_svg]:size-4" aria-hidden="true">{icon}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

export function PageGuide() {
  const pathname = usePathname();
  const guide = React.useMemo(() => findGuide(pathname), [pathname]);
  const [open, setOpen] = React.useState(false);
  const [lang, setLang] = React.useState<GuideLang | null>(null);

  if (!guide) return null;
  const current: GuideLang = lang ?? 'en';
  const say = (l: L) => l[current];

  const openGuide = () => {
    if (lang == null) setLang(initialLang());
    setOpen(true);
  };
  const pick = (next: GuideLang) => {
    setLang(next);
    try { window.localStorage.setItem(LANG_KEY, next); } catch { /* storage blocked */ }
  };

  return (
    <>
      <button
        type="button"
        onClick={openGuide}
        title="Page guide / Sayfa kılavuzu"
        aria-label="Page guide"
        className="grid h-[37px] w-[41px] cursor-pointer place-items-center rounded-md text-secondary-700 transition-colors hover:text-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary-700 dark:text-primary-50 dark:hover:text-primary-200"
      >
        <BookOpen className="h-[25px] w-[25px]" strokeWidth={1.5} />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-md">
          <SheetHeader className="gap-3 border-b border-primary-100 px-6 pt-6 pb-4 dark:border-primary-600">
            <div className="flex items-center gap-2 text-[12px] font-medium text-primary-400 dark:text-primary-200">
              <BookOpen className="size-4" aria-hidden="true" />
              {current === 'tr' ? 'Sayfa kılavuzu' : 'Page guide'}
            </div>
            <SheetTitle className="pr-8 text-[18px] font-semibold text-primary-700 dark:text-primary-50">{say(guide.title)}</SheetTitle>
            <SheetDescription className="sr-only">{say(guide.purpose)}</SheetDescription>
            <div role="radiogroup" aria-label="Language / Dil" className="inline-flex w-fit rounded-md border border-primary-100 p-0.5 dark:border-primary-600">
              {(['en', 'tr'] as const).map(code => (
                <button
                  key={code}
                  type="button"
                  role="radio"
                  aria-checked={current === code}
                  onClick={() => pick(code)}
                  className={cn(
                    'h-7 cursor-pointer rounded px-3 text-[12px] font-medium transition-colors',
                    current === code
                      ? 'bg-secondary-700 text-white dark:bg-secondary-50 dark:text-primary-950'
                      : 'text-primary-500 hover:bg-ui-hover-bg dark:text-primary-100',
                  )}
                >
                  {code === 'en' ? 'English' : 'Türkçe'}
                </button>
              ))}
            </div>
          </SheetHeader>

          <div className="flex flex-col gap-6 px-6 py-5 text-[13px] leading-[1.55] text-primary-600 dark:text-primary-100">
            <Section icon={<Target />} title={say(HEADINGS.purpose)}>
              <p>{say(guide.purpose)}</p>
            </Section>

            {guide.steps.length > 0 && (
              <Section icon={<ListChecks />} title={say(HEADINGS.steps)}>
                <ol className="flex flex-col gap-2">
                  {guide.steps.map((step, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-50 text-[11px] font-semibold text-primary-600 tabular-nums dark:bg-primary-700 dark:text-primary-50">
                        {i + 1}
                      </span>
                      <span>{say(step)}</span>
                    </li>
                  ))}
                </ol>
              </Section>
            )}

            {guide.data.length > 0 && (
              <Section icon={<Database />} title={say(HEADINGS.data)}>
                <ul className="flex list-disc flex-col gap-1.5 pl-5 marker:text-primary-300">
                  {guide.data.map((line, i) => <li key={i}>{say(line)}</li>)}
                </ul>
              </Section>
            )}

            {guide.tips && guide.tips.length > 0 && (
              <Section icon={<Lightbulb />} title={say(HEADINGS.tips)}>
                <ul className="flex flex-col gap-1.5 rounded-md bg-primary-50 px-4 py-3 dark:bg-primary-800">
                  {guide.tips.map((line, i) => <li key={i}>{say(line)}</li>)}
                </ul>
              </Section>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
