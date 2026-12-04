import { supabase } from "@/integrations/supabase/client";

export interface StaffDepartment {
  id: string;
  key: string;
  label: string;
  description: string | null;
  is_active: boolean;
}

export interface StaffRole {
  id: string;
  key: string;
  role_name: string;
  department_id: string | null;
  department_label?: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

type ManageStaffAction =
  | {
      action: "create";
      email: string;
      full_name?: string;
      password?: string;
      staff_role_id: string;
      employee_id?: string;
      hire_date?: string;
      notes?: string;
    }
  | {
      action: "update";
      staff_id: string;
      staff_role_id: string;
      employee_id?: string;
      hire_date?: string;
      notes?: string;
    }
  | { action: "delete"; staff_id: string }
  | { action: "set-status"; staff_id: string; employment_status: StaffMember["employment_status"] }
  | { action: "assign-role-tasks"; staff_role_id: string; task_keys: string[] };

async function invokeManageStaff(body: ManageStaffAction) {
  const { data, error } = await supabase.functions.invoke("admin-manage-staff", { body });
  const payload = data as { success?: boolean; error?: string; message?: string } | null;
  if (error) {
    throw new Error(payload?.error || error.message || "Staff request failed");
  }
  if (payload && payload.success === false) {
    throw new Error(payload.error || "Staff request failed");
  }
  return payload;
}

export interface StaffMember {
  id: string;
  user_id: string;
  staff_role_id: string;
  employee_id: string;
  department_id: string | null;
  hire_date: string | null;
  employment_status: "active" | "on_leave" | "suspended" | "terminated";
  supervisor_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffMemberView extends StaffMember {
  full_name?: string;
  email?: string;
  phone?: string;
  role_name?: string;
  department_label?: string;
  tasks?: Array<{ task_key: string }>;
}

export interface ActivityLog {
  id: string;
  staff_id: string;
  activity_type: string;
  activity_description: string;
  created_at: string;
}

class StaffManagementService {
  // ===== DEPARTMENTS =====
  async getDepartments(): Promise<StaffDepartment[]> {
    const { data, error } = await supabase
      .from("staff_departments")
      .select("*")
      .eq("is_active", true)
      .order("label");

    if (error) throw error;
    return data || [];
  }

  async createDepartment(
    key: string,
    label: string,
    description?: string
  ): Promise<StaffDepartment> {
    const { data, error } = await supabase
      .from("staff_departments")
      .insert([{ key, label, description }])
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  // ===== ROLES =====
  async getRoles(): Promise<StaffRole[]> {
    const withDept = await supabase
      .from("staff_roles")
      .select("*, department:staff_departments(label)")
      .eq("is_active", true)
      .order("role_name");

    const { data, error } = withDept.error
      ? await supabase.from("staff_roles").select("*").eq("is_active", true).order("role_name")
      : withDept;

    if (error) throw error;
    return (data || []).map((role: StaffRole & { department?: { label?: string } | null }) => ({
      ...role,
      department_label: role.department?.label ?? role.department_label ?? null,
    }));
  }

  async getRoleWithTasks(roleId: string): Promise<{
    role: StaffRole;
    tasks: string[];
  }> {
    const { data: roleData, error: roleError } = await supabase
      .from("staff_roles")
      .select("*")
      .eq("id", roleId)
      .single();

    if (roleError) throw roleError;

    const { data: taskData, error: taskError } = await supabase
      .from("staff_role_task_assignments")
      .select("task_key")
      .eq("staff_role_id", roleId);

    if (taskError) throw taskError;

    return {
      role: roleData,
      tasks: (taskData || []).map((t) => t.task_key),
    };
  }

  async createRole(
    key: string,
    role_name: string,
    department_id: string | null,
    description?: string
  ): Promise<StaffRole> {
    const { data, error } = await supabase
      .from("staff_roles")
      .insert([{ key, role_name, department_id, description }])
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async updateRole(
    roleId: string,
    updates: Partial<Omit<StaffRole, "id" | "created_at" | "updated_at">>
  ): Promise<StaffRole> {
    const { data, error } = await supabase
      .from("staff_roles")
      .update(updates)
      .eq("id", roleId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  async deleteRole(roleId: string): Promise<void> {
    const { error } = await supabase
      .from("staff_roles")
      .update({ is_active: false })
      .eq("id", roleId);

    if (error) throw error;
  }

  // ===== ROLE TASK ASSIGNMENTS =====
  async getTasksForRole(roleId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from("staff_role_task_assignments")
      .select("task_key")
      .eq("staff_role_id", roleId);

    if (error) throw error;
    return (data || []).map((t) => t.task_key);
  }

  async assignTasksToRole(roleId: string, taskKeys: string[]): Promise<void> {
    await invokeManageStaff({
      action: "assign-role-tasks",
      staff_role_id: roleId,
      task_keys: taskKeys,
    });
  }

  // ===== STAFF MEMBERS =====
  async getStaffMembers(): Promise<StaffMemberView[]> {
    const { data, error } = await supabase
      .from("staff_members_view")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data || [];
  }

  async getStaffMember(staffId: string): Promise<StaffMemberView> {
    const { data, error } = await supabase
      .from("staff_members_view")
      .select("*")
      .eq("id", staffId)
      .single();

    if (error) throw error;
    return data;
  }

  async createStaffMember(input: {
    email: string;
    full_name?: string;
    password?: string;
    staff_role_id: string;
    employee_id?: string;
    hire_date?: string;
    notes?: string;
  }): Promise<void> {
    await invokeManageStaff({
      action: "create",
      email: input.email,
      full_name: input.full_name,
      password: input.password,
      staff_role_id: input.staff_role_id,
      employee_id: input.employee_id,
      hire_date: input.hire_date,
      notes: input.notes,
    });
  }

  async updateStaffMember(
    staffId: string,
    updates: { staff_role_id: string; employee_id?: string; hire_date?: string; notes?: string }
  ): Promise<void> {
    await invokeManageStaff({
      action: "update",
      staff_id: staffId,
      staff_role_id: updates.staff_role_id,
      employee_id: updates.employee_id,
      hire_date: updates.hire_date,
      notes: updates.notes,
    });
  }

  async deleteStaffMember(staffId: string): Promise<void> {
    await invokeManageStaff({ action: "delete", staff_id: staffId });
  }

  async changeEmploymentStatus(
    staffId: string,
    status: "active" | "on_leave" | "suspended" | "terminated"
  ): Promise<void> {
    await invokeManageStaff({
      action: "set-status",
      staff_id: staffId,
      employment_status: status,
    });
  }

  async getStaffByUserId(userId: string): Promise<StaffMemberView | null> {
    const { data, error } = await supabase
      .from("staff_members_view")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    return data || null;
  }

  // ===== ACTIVITY LOGS =====
  async getActivityLogs(limit: number = 100): Promise<ActivityLog[]> {
    const { data, error } = await supabase
      .from("staff_activity_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) throw error;
    return data || [];
  }

  async getActivityLogsForStaff(staffId: string): Promise<ActivityLog[]> {
    const { data, error } = await supabase
      .from("staff_activity_logs")
      .select("*")
      .eq("staff_id", staffId)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return data || [];
  }

  async logActivity(
    staffId: string,
    activityType: string,
    description: string
  ): Promise<void> {
    const { error } = await supabase.from("staff_activity_logs").insert([
      {
        staff_id: staffId,
        activity_type: activityType,
        activity_description: description,
      },
    ]);

    if (error) {
      console.error("Failed to log activity:", error);
      // Don't throw - logging failures shouldn't break the main operation
    }
  }

  // ===== STATISTICS =====
  async getStaffStatistics(): Promise<{
    total: number;
    active: number;
    onLeave: number;
    suspended: number;
    terminated: number;
    byDepartment: Record<string, number>;
    byRole: Record<string, number>;
  }> {
    const { data, error } = await supabase
      .from("staff_members_view")
      .select("*");

    if (error) throw error;

    const staff = data || [];
    const stats = {
      total: staff.length,
      active: staff.filter((s) => s.employment_status === "active").length,
      onLeave: staff.filter((s) => s.employment_status === "on_leave").length,
      suspended: staff.filter((s) => s.employment_status === "suspended").length,
      terminated: staff.filter((s) => s.employment_status === "terminated").length,
      byDepartment: {} as Record<string, number>,
      byRole: {} as Record<string, number>,
    };

    for (const member of staff) {
      if (member.department_label) {
        stats.byDepartment[member.department_label] =
          (stats.byDepartment[member.department_label] || 0) + 1;
      }
      if (member.role_name) {
        stats.byRole[member.role_name] = (stats.byRole[member.role_name] || 0) + 1;
      }
    }

    return stats;
  }
}

export const staffManagementService = new StaffManagementService();
