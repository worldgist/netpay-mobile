-- Operational compliance workspace: cases, incidents, policies, and action logs.

CREATE TABLE IF NOT EXISTS public.compliance_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_number TEXT NOT NULL UNIQUE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'account_review'
    CHECK (category IN ('aml', 'fraud', 'kyc', 'ndpr', 'account_review', 'sar', 'other')),
  severity TEXT NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'investigating', 'escalated', 'resolved', 'closed')),
  source TEXT,
  related_reference TEXT,
  assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  opened_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolution TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.compliance_case_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.compliance_cases(id) ON DELETE CASCADE,
  author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.compliance_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'contained', 'resolved')),
  systems_impacted TEXT,
  details TEXT,
  action_taken TEXT,
  reported_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.compliance_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'policy',
  version TEXT NOT NULL DEFAULT 'v1.0',
  body TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.compliance_action_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  case_id UUID REFERENCES public.compliance_cases(id) ON DELETE SET NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS compliance_cases_status_idx ON public.compliance_cases (status, created_at DESC);
CREATE INDEX IF NOT EXISTS compliance_cases_user_idx ON public.compliance_cases (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS compliance_case_notes_case_idx ON public.compliance_case_notes (case_id, created_at DESC);
CREATE INDEX IF NOT EXISTS compliance_incidents_status_idx ON public.compliance_incidents (status, created_at DESC);
CREATE INDEX IF NOT EXISTS compliance_action_logs_created_idx ON public.compliance_action_logs (created_at DESC);

ALTER TABLE public.compliance_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_case_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compliance_action_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage compliance_cases" ON public.compliance_cases;
CREATE POLICY "Admins manage compliance_cases"
ON public.compliance_cases FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins manage compliance_case_notes" ON public.compliance_case_notes;
CREATE POLICY "Admins manage compliance_case_notes"
ON public.compliance_case_notes FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins manage compliance_incidents" ON public.compliance_incidents;
CREATE POLICY "Admins manage compliance_incidents"
ON public.compliance_incidents FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins manage compliance_policies" ON public.compliance_policies;
CREATE POLICY "Admins manage compliance_policies"
ON public.compliance_policies FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins read compliance_action_logs" ON public.compliance_action_logs;
CREATE POLICY "Admins read compliance_action_logs"
ON public.compliance_action_logs FOR SELECT TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "Admins insert compliance_action_logs" ON public.compliance_action_logs;
CREATE POLICY "Admins insert compliance_action_logs"
ON public.compliance_action_logs FOR INSERT TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

INSERT INTO public.compliance_policies (name, slug, category, version, body)
VALUES
  (
    'Anti-Money Laundering (AML) & CFT',
    'aml-cft',
    'aml',
    'v1.0',
    'NetPay monitors wallet funding, transfers, and bill payments for unusual patterns. Compliance officers open an AML case when velocity, amount, or account age is inconsistent with the customer profile. Freeze the wallet if risk is high, collect a source-of-funds note, and escalate a SAR-style case when suspicion remains. Do not tip off the customer that a report may be filed.'
  ),
  (
    'KYC / Identity',
    'kyc-identity',
    'kyc',
    'v1.0',
    'Virtual accounts and funding may require NIN or BVN. Officers review whether identity is on file (masked last 4 only in this console). Missing identity on a high-value or frozen account is a KYC case. Never export full NIN/BVN from this workspace.'
  ),
  (
    'NDPR / Data Protection',
    'ndpr',
    'ndpr',
    'v1.0',
    'Account deletion requests are retained for legal record-keeping. Officers confirm the request, check open transactions, and mark the deleted-account record. Personal data in cases must be limited to what is needed to investigate. Access is admin/compliance staff only.'
  ),
  (
    'Account Freeze Procedure',
    'account-freeze',
    'account_review',
    'v1.0',
    '1) Open or attach a compliance case. 2) Record the reason. 3) Set the profile status to suspended. 4) Add a case note with evidence (transaction refs). 5) Reactivate only after resolution is written. Suspended users cannot operate the wallet until status is active again.'
  ),
  (
    'Incident Response',
    'incident-response',
    'policy',
    'v1.0',
    'Log every security or compliance event: title, severity, systems impacted, and action taken. Contain first (freeze accounts, rotate access), then investigate, then mark resolved with an outcome. High/critical incidents should be escalated to a linked case.'
  )
ON CONFLICT (slug) DO NOTHING;
