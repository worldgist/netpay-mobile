/**
 * Staff Management System Type Definitions
 * Complete type safety for staff management operations
 */

// Core types matching database schema
export interface StaffDepartment {
  id: string;
  key: string;
  label: string;
  description: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface StaffRole {
  id: string;
  key: string;
  role_name: string;
  department_id: string | null;
  description: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffMember {
  id: string;
  user_id: string;
  staff_role_id: string;
  employee_id: string;
  department_id: string | null;
  hire_date: string | null;
  employment_status: EmploymentStatus;
  supervisor_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffActivityLog {
  id: string;
  staff_id: string;
  activity_type: string;
  activity_description: string;
  created_at: string;
}

export interface StaffRoleTaskAssignment {
  id: string;
  staff_role_id: string;
  task_key: string;
  created_at: string;
}

// View type (from staff_members_view)
export interface StaffMembersView extends StaffMember {
  full_name?: string;
  email?: string;
  phone?: string;
  role_id?: string;
  role_key?: string;
  role_name?: string;
  department_id?: string;
  department_key?: string;
  department_label?: string;
  tasks?: Array<{ task_key: string }>;
}

// DTOs for API operations
export interface CreateStaffRequest {
  user_id: string;
  staff_role_id: string;
  employee_id: string;
  department_id?: string;
  hire_date?: string;
  notes?: string;
  supervisor_id?: string;
}

export interface UpdateStaffRequest {
  staff_role_id?: string;
  department_id?: string;
  hire_date?: string;
  employment_status?: EmploymentStatus;
  notes?: string;
  supervisor_id?: string;
}

export interface AssignRoleTasksRequest {
  roleId: string;
  taskKeys: string[];
}

export interface StaffStatsResponse {
  total: number;
  active: number;
  onLeave: number;
  suspended: number;
  terminated: number;
  byDepartment: Record<string, number>;
  byRole: Record<string, number>;
}

// Employment status type
export type EmploymentStatus = "active" | "on_leave" | "suspended" | "terminated";

// Role keys from predefined roles
export type PredefinedRoleKey =
  | "finance_officer"
  | "treasury_officer"
  | "vending_manager"
  | "provider_manager"
  | "support_agent"
  | "hr_manager"
  | "compliance_officer"
  | "content_manager"
  | "it_admin";

// Department keys
export type DepartmentKey =
  | "finance"
  | "operations"
  | "support"
  | "people"
  | "compliance"
  | "marketing"
  | "technology";

// Activity types
export enum ActivityType {
  STAFF_ADDED = "STAFF_ADDED",
  STAFF_UPDATED = "STAFF_UPDATED",
  STAFF_DELETED = "STAFF_DELETED",
  ROLE_CREATED = "ROLE_CREATED",
  ROLE_UPDATED = "ROLE_UPDATED",
  ROLE_DELETED = "ROLE_DELETED",
  TASKS_ASSIGNED = "TASKS_ASSIGNED",
  STATUS_CHANGED = "STATUS_CHANGED",
  ROLE_CHANGED = "ROLE_CHANGED",
}

// Error types
export class StaffManagementError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 500
  ) {
    super(message);
    this.name = "StaffManagementError";
  }
}

// Validation types
export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

// Pagination types
export interface PaginationParams {
  page: number;
  limit: number;
  orderBy?: string;
  orderDirection?: "asc" | "desc";
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

// Filter types
export interface StaffFilterParams {
  department_id?: string;
  staff_role_id?: string;
  employment_status?: EmploymentStatus;
  search?: string;
}

export interface ActivityLogFilterParams {
  staff_id?: string;
  activity_type?: ActivityType;
  dateFrom?: Date;
  dateTo?: Date;
}

// Permission types
export interface RolePermissions {
  canManageStaff: boolean;
  canGrantRoles: boolean;
  canDeleteRoles: boolean;
  canSuspendStaff: boolean;
  canTerminateStaff: boolean;
  assignedTasks: string[];
}

// Audit types
export interface AuditEntry {
  id: string;
  staffId: string;
  userId: string;
  action: ActivityType;
  changes: Record<string, { from: unknown; to: unknown }>;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}
