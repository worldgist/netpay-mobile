-- Seed staff roles with task assignments based on STAFF_ROLE_TEMPLATES
-- These should match the roles defined in src/config/staff-roles.ts

UPDATE public.staff_roles SET key = 'finance_officer' WHERE role_name = 'Finance Officer' AND COALESCE(key, '') <> 'finance_officer';
UPDATE public.staff_roles SET key = 'treasury_officer' WHERE role_name = 'Treasury Officer' AND COALESCE(key, '') <> 'treasury_officer';
UPDATE public.staff_roles SET key = 'vending_manager' WHERE role_name = 'Vending Manager' AND COALESCE(key, '') <> 'vending_manager';
UPDATE public.staff_roles SET key = 'provider_manager' WHERE role_name = 'Provider Manager' AND COALESCE(key, '') <> 'provider_manager';
UPDATE public.staff_roles SET key = 'support_agent' WHERE role_name = 'Support Agent' AND COALESCE(key, '') <> 'support_agent';
UPDATE public.staff_roles SET key = 'hr_manager' WHERE role_name = 'HR Manager' AND COALESCE(key, '') <> 'hr_manager';
UPDATE public.staff_roles SET key = 'compliance_officer' WHERE role_name = 'Compliance Officer' AND COALESCE(key, '') <> 'compliance_officer';
UPDATE public.staff_roles SET key = 'content_manager' WHERE role_name = 'Content Manager' AND COALESCE(key, '') <> 'content_manager';
UPDATE public.staff_roles SET key = 'it_admin' WHERE role_name = 'IT Admin' AND COALESCE(key, '') <> 'it_admin';

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'finance_officer', 'Finance Officer', id, 'Wallets, ledger, transactions, revenue, and treasury.', true
FROM public.staff_departments WHERE key = 'finance'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'finance_officer' OR role_name = 'Finance Officer');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'treasury_officer', 'Treasury Officer', id, 'Vendor balances, wallets, and virtual accounts.', true
FROM public.staff_departments WHERE key = 'finance'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'treasury_officer' OR role_name = 'Treasury Officer');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'vending_manager', 'Vending Manager', id, 'Airtime, data, electricity, cable, education, betting, and flights.', true
FROM public.staff_departments WHERE key = 'operations'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'vending_manager' OR role_name = 'Vending Manager');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'provider_manager', 'Provider Manager', id, 'SMEPLUG, Plustive, and Flutterwave provider consoles.', true
FROM public.staff_departments WHERE key = 'operations'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'provider_manager' OR role_name = 'Provider Manager');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'support_agent', 'Support Agent', id, 'Live support, customer accounts, and transaction lookup.', true
FROM public.staff_departments WHERE key = 'support'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'support_agent' OR role_name = 'Support Agent');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'hr_manager', 'HR Manager', id, 'HR records and customer directory. Staff access is super-admin only.', true
FROM public.staff_departments WHERE key = 'people'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'hr_manager' OR role_name = 'HR Manager');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'compliance_officer', 'Compliance Officer', id, 'Audits, compliance, and deleted accounts.', true
FROM public.staff_departments WHERE key = 'compliance'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'compliance_officer' OR role_name = 'Compliance Officer');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'content_manager', 'Content Manager', id, 'Site content, referrals, and customer messaging.', true
FROM public.staff_departments WHERE key = 'marketing'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'content_manager' OR role_name = 'Content Manager');

INSERT INTO public.staff_roles (key, role_name, department_id, description, is_active)
SELECT 'it_admin', 'IT Admin', id, 'App settings and audits. Cannot add staff or grant super-admin access.', true
FROM public.staff_departments WHERE key = 'technology'
AND NOT EXISTS (SELECT 1 FROM public.staff_roles WHERE key = 'it_admin' OR role_name = 'IT Admin');

-- Now assign tasks to each role
-- Finance Officer tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'analytics'
  UNION ALL SELECT 'treasury'
  UNION ALL SELECT 'wallets'
  UNION ALL SELECT 'virtual_accounts'
  UNION ALL SELECT 'ledger'
  UNION ALL SELECT 'transactions'
  UNION ALL SELECT 'platform_revenue'
) tasks
WHERE sr.key = 'finance_officer'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- Treasury Officer tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'treasury'
  UNION ALL SELECT 'wallets'
  UNION ALL SELECT 'virtual_accounts'
  UNION ALL SELECT 'ledger'
) tasks
WHERE sr.key = 'treasury_officer'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- Vending Manager tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'airtime'
  UNION ALL SELECT 'data_plans'
  UNION ALL SELECT 'electricity'
  UNION ALL SELECT 'cable_tv'
  UNION ALL SELECT 'education'
  UNION ALL SELECT 'betting'
  UNION ALL SELECT 'flights'
) tasks
WHERE sr.key = 'vending_manager'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- Provider Manager tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'smeplug'
  UNION ALL SELECT 'plustive'
  UNION ALL SELECT 'flutterwave'
  UNION ALL SELECT 'treasury'
) tasks
WHERE sr.key = 'provider_manager'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- Support Agent tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'support'
  UNION ALL SELECT 'users'
  UNION ALL SELECT 'transactions'
  UNION ALL SELECT 'notifications'
) tasks
WHERE sr.key = 'support_agent'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- HR Manager tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'hr'
  UNION ALL SELECT 'users'
) tasks
WHERE sr.key = 'hr_manager'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- Compliance Officer tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'compliance'
  UNION ALL SELECT 'audits'
  UNION ALL SELECT 'deleted_accounts'
  UNION ALL SELECT 'users'
) tasks
WHERE sr.key = 'compliance_officer'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- Content Manager tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'content'
  UNION ALL SELECT 'referrals'
  UNION ALL SELECT 'notifications'
  UNION ALL SELECT 'email_notifications'
) tasks
WHERE sr.key = 'content_manager'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;

-- IT Admin tasks
INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
SELECT sr.id, task_key
FROM public.staff_roles sr
CROSS JOIN (
  SELECT 'dashboard' AS task_key
  UNION ALL SELECT 'settings'
  UNION ALL SELECT 'audits'
  UNION ALL SELECT 'analytics'
) tasks
WHERE sr.key = 'it_admin'
ON CONFLICT (staff_role_id, task_key) DO NOTHING;
