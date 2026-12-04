-- Update admin_task_assignments trigger to use staff roles
-- This migration ensures that when a staff member is added, their tasks are automatically synced

CREATE OR REPLACE FUNCTION public.sync_staff_tasks_to_admin_assignments()
RETURNS TRIGGER AS $$
BEGIN
  -- When a staff member's role is updated, sync their tasks to admin_task_assignments
  IF NEW.staff_role_id IS NOT NULL THEN
    -- Delete old assignments
    DELETE FROM public.admin_task_assignments
    WHERE user_id = NEW.user_id;
    
    -- Insert new assignments based on role's task assignments
    INSERT INTO public.admin_task_assignments (user_id, task_key, granted_by)
    SELECT NEW.user_id, srta.task_key, auth.uid()
    FROM public.staff_role_task_assignments srta
    WHERE srta.staff_role_id = NEW.staff_role_id
    ON CONFLICT (user_id, task_key) DO NOTHING;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS sync_staff_tasks_trigger ON public.staff_members;

-- Create trigger
CREATE TRIGGER sync_staff_tasks_trigger
AFTER INSERT OR UPDATE ON public.staff_members
FOR EACH ROW
EXECUTE FUNCTION public.sync_staff_tasks_to_admin_assignments();

-- Create trigger for when role task assignments change
CREATE OR REPLACE FUNCTION public.sync_role_tasks_to_all_staff()
RETURNS TRIGGER AS $$
BEGIN
  -- When a role's task assignments change, update all staff members with that role
  DELETE FROM public.admin_task_assignments
  WHERE user_id IN (
    SELECT user_id FROM public.staff_members
    WHERE staff_role_id = NEW.staff_role_id
  );
  
  INSERT INTO public.admin_task_assignments (user_id, task_key, granted_by)
  SELECT sm.user_id, NEW.task_key, auth.uid()
  FROM public.staff_members sm
  WHERE sm.staff_role_id = NEW.staff_role_id
  ON CONFLICT (user_id, task_key) DO NOTHING;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS sync_role_tasks_trigger ON public.staff_role_task_assignments;

-- Create trigger
CREATE TRIGGER sync_role_tasks_trigger
AFTER INSERT ON public.staff_role_task_assignments
FOR EACH ROW
EXECUTE FUNCTION public.sync_role_tasks_to_all_staff();
