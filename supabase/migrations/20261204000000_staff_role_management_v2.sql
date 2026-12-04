-- Create staff_departments table
CREATE TABLE IF NOT EXISTS public.staff_departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Create staff_roles table (enhanced)
CREATE TABLE IF NOT EXISTS public.staff_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT UNIQUE NOT NULL,
  role_name TEXT NOT NULL,
  department_id UUID REFERENCES public.staff_departments(id) ON DELETE SET NULL,
  description TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.staff_departments ADD COLUMN IF NOT EXISTS key TEXT;
ALTER TABLE public.staff_departments ADD COLUMN IF NOT EXISTS label TEXT;
ALTER TABLE public.staff_departments ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.staff_departments ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;
ALTER TABLE public.staff_roles ADD COLUMN IF NOT EXISTS key TEXT;
ALTER TABLE public.staff_roles ADD COLUMN IF NOT EXISTS role_name TEXT;
ALTER TABLE public.staff_roles ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.staff_departments(id) ON DELETE SET NULL;
ALTER TABLE public.staff_roles ADD COLUMN IF NOT EXISTS description TEXT;
ALTER TABLE public.staff_roles ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Create staff_role_task_assignments table (many-to-many)
CREATE TABLE IF NOT EXISTS public.staff_role_task_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_role_id UUID NOT NULL REFERENCES public.staff_roles(id) ON DELETE CASCADE,
  task_key TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (staff_role_id, task_key)
);

-- Create staff_members table (enhanced)
CREATE TABLE IF NOT EXISTS public.staff_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_role_id UUID REFERENCES public.staff_roles(id) ON DELETE RESTRICT,
  employee_id TEXT,
  department_id UUID REFERENCES public.staff_departments(id) ON DELETE SET NULL,
  hire_date DATE,
  employment_status TEXT DEFAULT 'active',
  supervisor_id UUID REFERENCES public.staff_members(id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS staff_role_id UUID REFERENCES public.staff_roles(id) ON DELETE RESTRICT;
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS employee_id TEXT;
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES public.staff_departments(id) ON DELETE SET NULL;
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS hire_date DATE;
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS employment_status TEXT DEFAULT 'active';
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS supervisor_id UUID REFERENCES public.staff_members(id) ON DELETE SET NULL;
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now();
ALTER TABLE public.staff_members ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS staff_departments_key_key ON public.staff_departments(key);
CREATE UNIQUE INDEX IF NOT EXISTS staff_roles_key_key ON public.staff_roles(key);

-- Create staff_activity_logs table
CREATE TABLE IF NOT EXISTS public.staff_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES public.staff_members(id) ON DELETE CASCADE,
  activity_type TEXT NOT NULL,
  activity_description TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.staff_departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_role_task_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_activity_logs ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "staff_departments_admin_read" ON public.staff_departments;
DROP POLICY IF EXISTS "staff_departments_admin_write" ON public.staff_departments;
DROP POLICY IF EXISTS "staff_departments_admin_update" ON public.staff_departments;
DROP POLICY IF EXISTS "staff_roles_admin_read" ON public.staff_roles;
DROP POLICY IF EXISTS "staff_roles_admin_write" ON public.staff_roles;
DROP POLICY IF EXISTS "staff_roles_admin_update" ON public.staff_roles;
DROP POLICY IF EXISTS "staff_role_task_assignments_admin_read" ON public.staff_role_task_assignments;
DROP POLICY IF EXISTS "staff_role_task_assignments_admin_write" ON public.staff_role_task_assignments;
DROP POLICY IF EXISTS "staff_members_admin_read" ON public.staff_members;
DROP POLICY IF EXISTS "staff_members_admin_write" ON public.staff_members;
DROP POLICY IF EXISTS "staff_members_admin_update" ON public.staff_members;
DROP POLICY IF EXISTS "staff_activity_logs_admin_read" ON public.staff_activity_logs;
DROP POLICY IF EXISTS "staff_activity_logs_admin_write" ON public.staff_activity_logs;

-- Create policies for staff_departments
CREATE POLICY "staff_departments_admin_read"
ON public.staff_departments FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_departments_admin_write"
ON public.staff_departments FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_departments_admin_update"
ON public.staff_departments FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Create policies for staff_roles
CREATE POLICY "staff_roles_admin_read"
ON public.staff_roles FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_roles_admin_write"
ON public.staff_roles FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_roles_admin_update"
ON public.staff_roles FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Create policies for staff_role_task_assignments
CREATE POLICY "staff_role_task_assignments_admin_read"
ON public.staff_role_task_assignments FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_role_task_assignments_admin_write"
ON public.staff_role_task_assignments FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Create policies for staff_members
CREATE POLICY "staff_members_admin_read"
ON public.staff_members FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_members_admin_write"
ON public.staff_members FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_members_admin_update"
ON public.staff_members FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Create policies for staff_activity_logs
CREATE POLICY "staff_activity_logs_admin_read"
ON public.staff_activity_logs FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "staff_activity_logs_admin_write"
ON public.staff_activity_logs FOR INSERT
TO authenticated
WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS staff_members_user_id_idx ON public.staff_members(user_id);
CREATE INDEX IF NOT EXISTS staff_members_staff_role_id_idx ON public.staff_members(staff_role_id);
CREATE INDEX IF NOT EXISTS staff_members_department_id_idx ON public.staff_members(department_id);
CREATE INDEX IF NOT EXISTS staff_role_task_assignments_staff_role_id_idx ON public.staff_role_task_assignments(staff_role_id);
CREATE INDEX IF NOT EXISTS staff_activity_logs_staff_id_idx ON public.staff_activity_logs(staff_id);

-- Create view for staff with their roles and tasks
CREATE OR REPLACE VIEW public.staff_members_view AS
SELECT
  sm.id,
  sm.user_id,
  sm.employee_id,
  sm.employment_status,
  sm.hire_date,
  sm.created_at,
  sm.updated_at,
  p.full_name,
  p.email,
  p.phone,
  sr.id as role_id,
  sr.key as role_key,
  sr.role_name,
  sd.id as department_id,
  sd.key as department_key,
  sd.label as department_label,
  COALESCE(
    json_agg(
      json_build_object('task_key', srta.task_key)
    ) FILTER (WHERE srta.task_key IS NOT NULL),
    '[]'::json
  ) as tasks
FROM public.staff_members sm
LEFT JOIN auth.users u ON sm.user_id = u.id
LEFT JOIN public.profiles p ON u.id = p.id
LEFT JOIN public.staff_roles sr ON sm.staff_role_id = sr.id
LEFT JOIN public.staff_departments sd ON sm.department_id = sd.id
LEFT JOIN public.staff_role_task_assignments srta ON sr.id = srta.staff_role_id
GROUP BY sm.id, p.full_name, p.email, p.phone, sr.id, sr.key, sr.role_name, sd.id, sd.key, sd.label;

-- Function to assign tasks to staff role
CREATE OR REPLACE FUNCTION public.assign_tasks_to_role(
  p_role_id UUID,
  p_task_keys TEXT[]
)
RETURNS TABLE(success BOOLEAN, message TEXT) AS $$
BEGIN
  -- Delete existing assignments for this role
  DELETE FROM public.staff_role_task_assignments
  WHERE staff_role_id = p_role_id;

  -- Insert new assignments
  INSERT INTO public.staff_role_task_assignments (staff_role_id, task_key)
  SELECT p_role_id, task_key
  FROM unnest(p_task_keys) AS task_key
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT true::BOOLEAN, 'Tasks assigned successfully'::TEXT;
EXCEPTION WHEN OTHERS THEN
  RETURN QUERY SELECT false::BOOLEAN, SQLERRM::TEXT;
END;
$$ LANGUAGE plpgsql;

-- Function to get staff member with their tasks
CREATE OR REPLACE FUNCTION public.get_staff_tasks(p_staff_id UUID)
RETURNS TABLE(task_key TEXT) AS $$
SELECT DISTINCT srta.task_key
FROM public.staff_members sm
JOIN public.staff_roles sr ON sm.staff_role_id = sr.id
JOIN public.staff_role_task_assignments srta ON sr.id = srta.staff_role_id
WHERE sm.id = p_staff_id;
$$ LANGUAGE SQL;

-- Function to log staff activity
CREATE OR REPLACE FUNCTION public.log_staff_activity(
  p_staff_id UUID,
  p_activity_type TEXT,
  p_activity_description TEXT
)
RETURNS TABLE(success BOOLEAN) AS $$
BEGIN
  INSERT INTO public.staff_activity_logs (staff_id, activity_type, activity_description)
  VALUES (p_staff_id, p_activity_type, p_activity_description);
  
  RETURN QUERY SELECT true::BOOLEAN;
EXCEPTION WHEN OTHERS THEN
  RETURN QUERY SELECT false::BOOLEAN;
END;
$$ LANGUAGE plpgsql;

-- Seed default departments
INSERT INTO public.staff_departments (key, label, description)
VALUES
  ('finance', 'Finance', 'Finance department - handles wallets, treasury, and transactions'),
  ('operations', 'Operations', 'Operations department - handles vending services and providers'),
  ('support', 'Customer Support', 'Customer support department - handles support tickets and customer issues'),
  ('people', 'People / HR', 'People and HR department - handles staff and HR operations'),
  ('compliance', 'Compliance', 'Compliance department - handles audits and compliance'),
  ('marketing', 'Marketing', 'Marketing department - handles content and referrals'),
  ('technology', 'Technology', 'Technology department - handles settings and IT operations')
ON CONFLICT (key) DO NOTHING;
