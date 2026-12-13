// The deal columns a ClickUp task fills — shared by the nightly top-up and the live sync.
import type { OpportunityCandidate } from './importOpportunitiesMapping';

export type DealKind = 'opportunity' | 'potential';
export type FieldValue = string | number | boolean | null | unknown[] | Record<string, unknown>;
export interface Conflict { clickup: FieldValue; at: string; note?: string }

/** The deal columns a ClickUp task fills, by kind (the import's mapping). Stage is handled apart. */
export function dealFields(c: OpportunityCandidate, kind: DealKind): Record<string, FieldValue> {
  const common: Record<string, FieldValue> = {
    title: c.siteName, brand: c.brand, external_stage_label: c.statusOpRaw, external_project_code: c.externalProjectCode,
    estimated_value: c.dealSize, deposit: c.deposit, payment_raw: c.paymentRaw, targeted: c.targeted,
    to_do_raw: c.toDoRaw, request_raw: c.requestRaw, direct_contact_raw: c.directContactRaw,
    project_type_raw: c.projectTypeRaw, industry_raw: c.industryRaw, state: c.state, formatted_address: c.formattedAddress,
    source_raw_label: c.sourceRaw, tags: c.tags,
  };
  return kind === 'opportunity' ? { ...common, deadline: c.dueDate } : { ...common, due_date: c.dueDate, date_done: c.dateDone };
}
