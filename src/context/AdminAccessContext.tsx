import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { ensureProfileExists } from "@/utils/profile";

export type StaffRole = "admin" | "support" | "hr" | "finance" | "risk" | "marketing" | "moderator";
export type AllowedRoles = "all" | StaffRole[];

interface AdminAccessContextValue {
  roles: StaffRole[];
  loading: boolean;
  isAuthenticated: boolean;
  session: Session | null;
  hasDbAdminRole: boolean;
  isSuperAdmin: boolean;
  taskKeys: string[];
  refresh: () => Promise<StaffRole[]>;
  hasRole: (role: StaffRole) => boolean;
  canAccess: (allowed?: AllowedRoles) => boolean;
  canAccessTask: (taskKey: string) => boolean;
}

const AdminAccessContext = createContext<AdminAccessContextValue | undefined>(undefined);

const ALLOWED_LOGIN_ROLES: StaffRole[] = ["admin", "support", "hr", "finance", "risk", "marketing", "moderator"];

const normalizeRole = (role: string | null | undefined): StaffRole | null => {
  const normalized = role?.toLowerCase();
  switch (normalized) {
    case "admin":
    case "support":
    case "hr":
    case "finance":
    case "risk":
    case "marketing":
    case "moderator":
      return normalized;
    default:
      return null;
  }
};

export const AdminAccessProvider = ({ children }: { children: ReactNode }) => {
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [hasDbAdminRole, setHasDbAdminRole] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [taskKeys, setTaskKeys] = useState<string[]>([]);

  const deriveRolesFromMetadata = (userSession: Session | null): StaffRole[] => {
    if (!userSession?.user) return [];
    const collected = new Set<StaffRole>();

    const pushRole = (value: unknown) => {
      if (typeof value === "string") {
        const normalized = normalizeRole(value);
        if (normalized) collected.add(normalized);
      }
    };

    const appMeta = userSession.user.app_metadata ?? {};
    const userMeta = userSession.user.user_metadata ?? {};

    [appMeta.role, userMeta.role].forEach(pushRole);

    const appRoles = Array.isArray(appMeta.roles) ? appMeta.roles : [];
    const userRoles = Array.isArray(userMeta.roles) ? userMeta.roles : [];
    const tags = Array.isArray(userMeta.tags) ? userMeta.tags : [];

    [...appRoles, ...userRoles, ...tags].forEach(pushRole);

    if (typeof userMeta.is_admin === "boolean" && userMeta.is_admin) collected.add("admin");
    if (typeof userMeta.is_staff === "boolean" && userMeta.is_staff) collected.add("support");
    if (typeof userMeta.is_support === "boolean" && userMeta.is_support) collected.add("support");
    if (typeof userMeta.hr === "boolean" && userMeta.hr) collected.add("hr");

    const email = userSession.user.email?.toLowerCase();
    if (email?.endsWith("@netppay.com")) {
      collected.add("admin");
    }

    return Array.from(collected);
  };

  const fetchRoles = useCallback(async (): Promise<StaffRole[]> => {
    setLoading(true);
    const {
      data: { session: currentSession },
    } = await supabase.auth.getSession();

    setSession(currentSession ?? null);

    if (!currentSession) {
      setRoles([]);
      setIsAuthenticated(false);
      setHasDbAdminRole(false);
      setIsSuperAdmin(false);
      setTaskKeys([]);
      setLoading(false);
      return [];
    }

    try {
      await ensureProfileExists(currentSession.user);

      // Query user_roles with proper error handling for 406 errors
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", currentSession.user.id);

      if (error) {
        // Handle 406 Not Acceptable errors gracefully
        if (error.code === '406' || error.message?.includes('406')) {
          console.warn("AdminAccess: 406 error loading user_roles (likely Accept header issue), continuing with metadata roles only", error);
        } else {
          console.warn("AdminAccess: unable to load user_roles", error);
        }
      }

      const dbRoles = (data ?? [])
        .map((entry) => normalizeRole(entry.role))
        .filter((role): role is StaffRole => Boolean(role));

      const metadataRoles = deriveRolesFromMetadata(currentSession);

      const combined = Array.from(new Set<StaffRole>([...dbRoles, ...metadataRoles]));
      const dbAdmin = dbRoles.includes("admin");

      const { data: staffRow, error: staffLookupError } = await supabase
        .from("staff_members")
        .select("id, employment_status")
        .eq("user_id", currentSession.user.id)
        .maybeSingle();

      if (staffLookupError) {
        console.warn("AdminAccess: staff_members lookup failed", staffLookupError);
      }

      const isActiveStaff = !staffLookupError && Boolean(staffRow) && staffRow?.employment_status === "active";
      const isStaffAccount = !staffLookupError && Boolean(staffRow);

      const { data: taskRows, error: taskError } = await supabase
        .from("admin_task_assignments")
        .select("task_key")
        .eq("user_id", currentSession.user.id);

      const assignedTasks = taskError
        ? []
        : (taskRows ?? []).map((row) => row.task_key).filter((key): key is string => Boolean(key));

      const superAdmin = !isStaffAccount && (dbAdmin || metadataRoles.includes("admin"));

      setRoles(combined);
      setHasDbAdminRole(dbAdmin || isActiveStaff || superAdmin);
      setTaskKeys(assignedTasks);
      setIsSuperAdmin(superAdmin);
      setIsAuthenticated(
        superAdmin ||
          isActiveStaff ||
          combined.some((role) => ALLOWED_LOGIN_ROLES.includes(role)),
      );
      return combined;
    } catch (err) {
      console.error("AdminAccess: unexpected error loading roles", err);
      setRoles([]);
      setIsAuthenticated(false);
      setHasDbAdminRole(false);
      setIsSuperAdmin(false);
      setTaskKeys([]);
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRoles();
    const { data: authListener } = supabase.auth.onAuthStateChange(() => {
      fetchRoles();
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [fetchRoles]);

  const hasRole = useCallback(
    (role: StaffRole) => {
      if (roles.includes("admin")) return true;
      return roles.includes(role);
    },
    [roles],
  );

  const canAccessTask = useCallback(
    (taskKey: string) => {
      if (isSuperAdmin) return true;
      if (!isAuthenticated) return false;
      if (taskKey === "staff") return false;
      return taskKeys.includes(taskKey);
    },
    [isAuthenticated, isSuperAdmin, taskKeys],
  );

  const canAccess = useCallback(
    (allowed: AllowedRoles = "all") => {
      if (!isAuthenticated) return false;
      if (roles.includes("admin")) return true;
      if (allowed === "all") {
        return roles.length > 0;
      }
      return allowed.some((role) => roles.includes(role));
    },
    [isAuthenticated, roles],
  );

  const contextValue = useMemo(
    () => ({
      roles,
      loading,
      isAuthenticated,
      session,
      hasDbAdminRole,
      isSuperAdmin,
      taskKeys,
      refresh: fetchRoles,
      hasRole,
      canAccess,
      canAccessTask,
    }),
    [roles, loading, isAuthenticated, session, hasDbAdminRole, isSuperAdmin, taskKeys, fetchRoles, hasRole, canAccess, canAccessTask],
  );

  return <AdminAccessContext.Provider value={contextValue}>{children}</AdminAccessContext.Provider>;
};

export const useAdminAccess = (): AdminAccessContextValue => {
  const ctx = useContext(AdminAccessContext);
  if (!ctx) {
    throw new Error("useAdminAccess must be used within an AdminAccessProvider");
  }
  return ctx;
};

