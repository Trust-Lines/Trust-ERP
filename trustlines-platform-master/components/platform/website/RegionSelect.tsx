'use client';

import { Select } from '@/components/platform/shared/Select';
import { WEB_REGIONS } from '@/lib/web-cms/regions';

interface Props {
  value: string | null;
  onChange: (region: string | null) => void;
  disabled?: boolean;
  label: string;
}

export function RegionSelect({ value, onChange, disabled, label }: Props) {
  return (
    <Select className="form-input w-full" aria-label={label} disabled={disabled} value={value ?? ''} onChange={e => onChange(e.target.value || null)}>
      <option value="">No region</option>
      {WEB_REGIONS.map(r => <option key={r.value} value={r.value}>{r.value === 'WEST' ? r.label : `${r.value} (${r.label})`}</option>)}
    </Select>
  );
}
