import { supabase } from "@/integrations/supabase/client";

export type ComplianceCaseStatus = "open" | "investigating" | "escalated" | "resolved" | "closed";
export type ComplianceSeverity = "low" | "medium" | "high" | "critical";
export type ComplianceCategory = "aml" | "fraud" | "kyc" | "ndpr" | "account_review" | "sar" | "other";

export type ComplianceCase = {
  id: string;
  case_number: string;
  user_id: string | null;
  title: string;
  category: ComplianceCategory;
  severity: ComplianceSeverity;
  status: ComplianceCaseStatus;
  source: string | null;
  related_reference: string | null;
  resolution: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  user?: { id: string; full_name: string | null; email: string | null; phone: string | null; status: string } | null;
};

export type ComplianceNote = {
  id: string;
  case_id: string;
  note: string;
  created_at: string;
};

export type ComplianceIncident = {
  id: string;
  title: string;
  severity: ComplianceSeverity;
  status: "open" | "contained" | "resolved";
  systems_impacted: string | null;
  details: string | null;
  action_taken: string | null;
  created_at: string;
  updated_at: string;
};

export type CompliancePolicy = {
  id: string;
  name: string;
  slug: string;
  category: string;
  version: string;
  body: string;
  updated_at: string;
};

export type ComplianceAction = {
  id: string;
  action: string;
  detail: string | null;
  target_user_id: string | null;
  case_id: string | null;
  created_at: string;
};

export type ComplianceSummary = {
  suspended_accounts: number;
  pending_deletions: number;
  open_cases: number;
  investigating_cases: number;
  open_incidents: number;
  kyc_nin_on_file: number;
  actions_90d: number;
};

export type KycRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  created_at: string;
  has_nin: boolean;
  nin_last4: string | null;
  nin_verified_at: string | null;
  has_bvn: boolean;
  bvn_last4: string | null;
};

type InvokeBody = Record<string, unknown>;

async function invoke<T>(body: InvokeBody): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-manage-compliance", { body });
  const payload = data as { success?: boolean; error?: string; message?: string; data?: T } | null;
  if (error) throw new Error(payload?.error || error.message || "Compliance request failed");
  if (payload && payload.success === false) throw new Error(payload.error || "Compliance request failed");
  return (payload?.data ?? payload) as T;
}

export const complianceService = {
  summary: () => invoke<ComplianceSummary>({ action: "summary" }),
  listCases: (status?: string) => invoke<ComplianceCase[]>({ action: "list-cases", status }),
  createCase: (input: {
    title: string;
    category: string;
    severity: string;
    email?: string;
    related_reference?: string;
    note?: string;
  }) => invoke<ComplianceCase>({ action: "create-case", ...input }),
  updateCase: (input: { case_id: string; status?: string; severity?: string; resolution?: string }) =>
    invoke<ComplianceCase>({ action: "update-case", ...input }),
  listNotes: (caseId: string) => invoke<ComplianceNote[]>({ action: "list-notes", case_id: caseId }),
  addNote: (caseId: string, note: string) => invoke<ComplianceNote>({ action: "add-note", case_id: caseId, note }),
  listIncidents: () => invoke<ComplianceIncident[]>({ action: "list-incidents" }),
  createIncident: (input: {
    title: string;
    severity: string;
    details?: string;
    systems_impacted?: string;
    action_taken?: string;
  }) => invoke<ComplianceIncident>({ action: "create-incident", ...input }),
  updateIncident: (incidentId: string, input: { status?: string; action_taken?: string }) =>
    invoke<ComplianceIncident>({ action: "update-incident", incident_id: incidentId, ...input }),
  setAccountStatus: (input: { user_id: string; status: "active" | "suspended"; reason: string; case_id?: string }) =>
    invoke<{ userId: string; status: string }>({ action: "set-account-status", ...input }),
  watchlist: () =>
    invoke<{
      suspended: Array<{ id: string; full_name: string | null; email: string | null; phone: string | null; status: string; updated_at: string }>;
      deletions: Array<{
        id: string;
        user_id: string;
        full_name: string | null;
        email: string | null;
        status: string;
        deletion_reason: string | null;
        requested_at: string;
      }>;
      open_cases: ComplianceCase[];
    }>({ action: "watchlist" }),
  listKyc: (search?: string) => invoke<KycRow[]>({ action: "list-kyc", search }),
  listPolicies: () => invoke<CompliancePolicy[]>({ action: "list-policies" }),
  upsertPolicy: (input: { id: string; name: string; version: string; body: string }) =>
    invoke<CompliancePolicy>({ action: "upsert-policy", ...input }),
  listActions: () => invoke<ComplianceAction[]>({ action: "list-actions" }),
};
