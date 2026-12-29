'use client';

import Link from 'next/link';
import { Checkbox } from '@/components/ui/checkbox';
import { RegionSelect } from './RegionSelect';
import { codeStatus, type AccessCodeRow } from '@/lib/web-cms/accessCodes';

interface Props {
  codes: AccessCodeRow[];
  isPrivate: boolean;
  onPrivateChange: (v: boolean) => void;
  codeIds: string[];
  onCodeIdsChange: (ids: string[]) => void;
  /** undefined = migration 194 is not applied yet (the field is then hidden). */
  region: string | null | undefined;
  onRegionChange: (region: string | null) => void;
  isPublished: boolean;
  disabled: boolean;
}

const STATUS_NOTE = { active: '', off: ' (off)', expired: ' (expired)' } as const;

// "Private" + the codes that open the project, in the editor's Publishing card.
export function ProjectPrivacyFields({ codes, isPrivate, onPrivateChange, codeIds, onCodeIdsChange, region, onRegionChange, isPublished, disabled }: Props) {
  const row = `flex items-start gap-2 text-[13px] ${disabled ? 'cursor-default' : 'cursor-pointer'}`;
  const opens = codes.some(c => codeIds.includes(c.id) && codeStatus(c) === 'active');

  return (
    <div className="mb-3.5">
      <label className={row}>
        <Checkbox disabled={disabled} checked={isPrivate} onCheckedChange={v => onPrivateChange(!!v)} />
        Private (only visible with an access code)
      </label>
      {isPrivate && region !== undefined && (
        <div className="mt-2.5">
          <div className="mb-1 text-[12px] font-semibold">Region</div>
          <RegionSelect label="Region" value={region} onChange={onRegionChange} disabled={disabled} />
          <p className="m-0 mt-1 text-[12px] text-ui-text-secondary">Only visitors with an access code see it. Making the project public clears it.</p>
        </div>
      )}
      {isPrivate && (
        <fieldset className="m-0 mt-2.5 min-w-0 rounded-[6px] border border-ui-divider p-3">
          <legend className="px-1 text-[12px] font-semibold">Codes that open this project</legend>
          {codes.length === 0 ? (
            <p className="m-0 text-[12px] text-ui-text-secondary">
              No access codes yet. <Link href="/marketing/website?tab=access_codes">Open Access codes</Link>
            </p>
          ) : (
            <div className="flex max-h-56 flex-col gap-2 overflow-y-auto p-0.5">
              {codes.map(c => (
                <label key={c.id} className={row}>
                  <Checkbox
                    disabled={disabled} checked={codeIds.includes(c.id)}
                    onCheckedChange={v => onCodeIdsChange(v ? [...codeIds, c.id] : codeIds.filter(x => x !== c.id))}
                  />
                  <span className="min-w-0 break-words" suppressHydrationWarning>{c.label}{STATUS_NOTE[codeStatus(c)]}</span>
                </label>
              ))}
            </div>
          )}
          {!opens && <p className="m-0 mt-2 text-[12px] text-warning-dark dark:text-warning-light">No working code selected: nobody can see this project on the website.</p>}
          {!isPublished && <p className="m-0 mt-2 text-[12px] text-ui-text-secondary">It also has to be published. A code never shows a draft.</p>}
        </fieldset>
      )}
    </div>
  );
}
