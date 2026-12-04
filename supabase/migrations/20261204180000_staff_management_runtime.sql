-- Unique staff user, richer view, task resync, and staff self-read policies.

DELETE FROM public.staff_members a
USING public.staff_members b
WHERE a.user_id = b.user_id
  AND a.created_at < b.created_at;

CREATE UNIQUE INDEX IF NOT EXISTS staff_members_user_id_unique
  ON public.staff_members (user_id);

DROP VIEW IF EXISTS public.staff_members_view;

CREATE VIEW public.staff_members_view AS
SELECT
  sm.id,
  sm.user_id,
  sm.staff_role_id,
  sm.employee_id,
  sm.department_id,
  sm.employment_status,
  sm.hire_date,
  sm.supervisor_id,
  sm.notes,
  sm.created_at,
  sm.updated_at,
  p.full_name,
  p.email,
  p.phone,
  sr.id AS role_id,
  sr.key AS role_key,
  sr.role_name,
  sd.key AS department_key,
  sd.label AS department_label,
  COALESCE(
    json_agg(
      json_build_object('task_key', srta.task_key)
    ) FILTER (WHERE srta.task_key IS NOT NULL),
    '[]'::json
  ) AS tasks
FROM public.staff_members sm
LEFT JOIN public.profiles p ON p.id = sm.user_id
LEFT JOIN public.staff_roles sr ON sr.id = sm.staff_role_id
LEFT JOIN public.staff_departments sd ON sd.id = COALESCE(sm.department_id, sr.department_id)
LEFT JOIN public.staff_role_task_assignments srta ON srta.staff_role_id = sr.id
GROUP BY
  sm.id, sm.user_id, sm.staff_role_id, sm.employee_id, sm.department_id,
  sm.employment_status, sm.hire_date, sm.supervisor_id, sm.notes,
  sm.created_at, sm.updated_at, p.full_name, p.email, p.phone,
  sr.id, sr.key, sr.role_name, sd.key, sd.label;

ALTER VIEW public.staff_members_view SET (security_invoker = true);
GRANT SELECT ON public.staff_members_view TO authenticated;

CREATE OR REPLACE FUNCTION public.resync_admin_tasks_for_role(p_role_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN
    IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
      RAISE EXCEPTION 'Unauthorized';
    END IF;
    IF EXISTS (SELECT 1 FROM public.staff_members WHERE user_id = auth.uid()) THEN
      RAISE EXCEPTION 'Unauthorized';
    END IF;
  END IF;

  DELETE FROM public.admin_task_assignments a
  USING public.staff_members sm
  WHERE a.user_id = sm.user_id
    AND sm.staff_role_id = p_role_id;

  INSERT INTO public.admin_task_assignments (user_id, task_key, granted_by)
  SELECT sm.user_id, srta.task_key, auth.uid()
  FROM public.staff_members sm
  JOIN public.staff_role_task_assignments srta ON srta.staff_role_id = sm.staff_role_id
  WHERE sm.staff_role_id = p_role_id
  ON CONFLICT (user_id, task_key) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_staff_tasks_to_admin_assignments()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.admin_task_assignments WHERE user_id = NEW.user_id;

  INSERT INTO public.admin_task_assignments (user_id, task_key, granted_by)
  SELECT NEW.user_id, srta.task_key, auth.uid()
  FROM public.staff_role_task_assignments srta
  WHERE srta.staff_role_id = NEW.staff_role_id
  ON CONFLICT (user_id, task_key) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.user_id, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_role_tasks_to_all_staff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  role_id uuid;
BEGIN
  role_id := COALESCE(NEW.staff_role_id, OLD.staff_role_id);
  IF role_id IS NOT NULL THEN
    PERFORM public.resync_admin_tasks_for_role(role_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS sync_staff_tasks_trigger ON public.staff_members;
CREATE TRIGGER sync_staff_tasks_trigger
AFTER INSERT OR UPDATE OF staff_role_id, user_id ON public.staff_members
FOR EACH ROW
EXECUTE FUNCTION public.sync_staff_tasks_to_admin_assignments();

DROP TRIGGER IF EXISTS sync_role_tasks_trigger ON public.staff_role_task_assignments;
CREATE TRIGGER sync_role_tasks_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.staff_role_task_assignments
FOR EACH ROW
EXECUTE FUNCTION public.sync_role_tasks_to_all_staff();

DROP POLICY IF EXISTS "staff_role_task_assignments_admin_delete" ON public.staff_role_task_assignments;
CREATE POLICY "staff_role_task_assignments_admin_delete"
ON public.staff_role_task_assignments FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "staff_members_admin_delete" ON public.staff_members;
CREATE POLICY "staff_members_admin_delete"
ON public.staff_members FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "staff_members_self_read" ON public.staff_members;
CREATE POLICY "staff_members_self_read"
ON public.staff_members FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

DROP POLICY IF EXISTS "staff_roles_self_read" ON public.staff_roles;
CREATE POLICY "staff_roles_self_read"
ON public.staff_roles FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR EXISTS (
    SELECT 1 FROM public.staff_members sm
    WHERE sm.user_id = auth.uid() AND sm.staff_role_id = staff_roles.id
  )
);

DROP POLICY IF EXISTS "staff_role_tasks_self_read" ON public.staff_role_task_assignments;
CREATE POLICY "staff_role_tasks_self_read"
ON public.staff_role_task_assignments FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR EXISTS (
    SELECT 1 FROM public.staff_members sm
    WHERE sm.user_id = auth.uid() AND sm.staff_role_id = staff_role_task_assignments.staff_role_id
  )
);

DROP POLICY IF EXISTS "staff_departments_self_read" ON public.staff_departments;
CREATE POLICY "staff_departments_self_read"
ON public.staff_departments FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Users can view own admin task assignments" ON public.admin_task_assignments;
CREATE POLICY "Users can view own admin task assignments"
ON public.admin_task_assignments
FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'::public.app_role));

GRANT EXECUTE ON FUNCTION public.resync_admin_tasks_for_role(uuid) TO authenticated, service_role;
