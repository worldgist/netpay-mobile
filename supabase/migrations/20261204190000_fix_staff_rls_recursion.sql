-- Fix infinite RLS recursion on staff_members (supervisor / nested EXISTS policies).

CREATE OR REPLACE FUNCTION public.staff_member_id_for(_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.staff_members WHERE user_id = _user_id LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_members
    WHERE user_id = _user_id
      AND COALESCE(employment_status, 'active') = 'active'
  );
$$;

GRANT EXECUTE ON FUNCTION public.staff_member_id_for(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_active_staff(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Supervisors can view their team" ON public.staff_members;
DROP POLICY IF EXISTS "Staff can view their own record" ON public.staff_members;
DROP POLICY IF EXISTS "Staff can view roles" ON public.staff_roles;
DROP POLICY IF EXISTS "Staff can view duties" ON public.staff_duties;
DROP POLICY IF EXISTS "Staff can view their own activity" ON public.staff_activity_logs;
DROP POLICY IF EXISTS "staff_roles_self_read" ON public.staff_roles;
DROP POLICY IF EXISTS "staff_role_tasks_self_read" ON public.staff_role_task_assignments;
DROP POLICY IF EXISTS "staff_members_self_read" ON public.staff_members;

CREATE POLICY "Staff can view their own record"
ON public.staff_members FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

CREATE POLICY "Supervisors can view their team"
ON public.staff_members FOR SELECT
TO authenticated
USING (supervisor_id = public.staff_member_id_for(auth.uid()));

CREATE POLICY "Staff can view roles"
ON public.staff_roles FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_active_staff(auth.uid())
);

CREATE POLICY "staff_roles_self_read"
ON public.staff_roles FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.staff_member_id_for(auth.uid()) IS NOT NULL
);

CREATE POLICY "Staff can view duties"
ON public.staff_duties FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.is_active_staff(auth.uid())
);

CREATE POLICY "Staff can view their own activity"
ON public.staff_activity_logs FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR staff_id = public.staff_member_id_for(auth.uid())
);

CREATE POLICY "staff_role_tasks_self_read"
ON public.staff_role_task_assignments FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.staff_member_id_for(auth.uid()) IS NOT NULL
);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'staff_members' AND column_name = 'role_id'
  ) THEN
    UPDATE public.staff_members
    SET staff_role_id = role_id
    WHERE staff_role_id IS NULL AND role_id IS NOT NULL;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
