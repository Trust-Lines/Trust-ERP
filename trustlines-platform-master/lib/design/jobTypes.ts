// Shapes the Design jobs workspace (/design/jobs) passes to its components.

export interface LeadBrief {
  id: string;
  customer_name: string | null; brand: string | null;
  city: string | null; street: string | null; state: string | null; address: string | null;
  project_type: string | null;
  matterport_link: string | null;
  scope_of_work: Record<string, boolean> | null;
  notes: Record<string, string> | null;
  /** The customer (Opportunity jobs) — its Brand Kits show on the job. */
  prospect_id?: string | null;
}
export interface IntakeFile { id: string; lead_intake_id: string; category: string; file_name: string; created_at: string }
export interface DesignFile { id: string; version_id: string; job_id: string; file_name: string; created_at: string }
export interface ProjectMeta { code: string | null; dropboxRoot: string | null; designRoot: string | null; isDraft: boolean }
