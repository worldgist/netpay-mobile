import { useEffect, useState, useCallback } from "react";
import { staffManagementService, type StaffMemberView } from "@/services/staffManagementService";
import { supabase } from "@/integrations/supabase/client";

interface UseStaffAccessResult {
  staffMember: StaffMemberView | null;
  staffTasks: string[];
  department: string | null;
  role: string | null;
  loading: boolean;
  error: Error | null;
  refresh: () => Promise<void>;
}

/**
 * Hook to get the current user's staff information and assigned tasks
 * This complements the AdminAccessContext by providing department and role info
 */
export function useStaffAccess(): UseStaffAccessResult {
  const [staffMember, setStaffMember] = useState<StaffMemberView | null>(null);
  const [staffTasks, setStaffTasks] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.user) {
        setStaffMember(null);
        setStaffTasks([]);
        return;
      }

      const member = await staffManagementService.getStaffByUserId(session.user.id);
      if (member) {
        setStaffMember(member);
        setStaffTasks(member.tasks?.map((t) => t.task_key) || []);
      } else {
        setStaffMember(null);
        setStaffTasks([]);
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      console.error("Error loading staff access:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();

    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      refresh();
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [refresh]);

  return {
    staffMember,
    staffTasks,
    department: staffMember?.department_label || null,
    role: staffMember?.role_name || null,
    loading,
    error,
    refresh,
  };
}
