/**
 * Staff Role Management Utilities
 * This module provides utilities for managing staff roles and their permissions
 */

import { ADMIN_TASKS } from "@/config/admin-tasks";
import { STAFF_ROLE_TEMPLATES, STAFF_DEPARTMENTS } from "@/config/staff-roles";

export type StaffRoleKey = typeof STAFF_ROLE_TEMPLATES[number]["key"];

export interface RoleConfig {
  key: StaffRoleKey;
  roleName: string;
  department: string;
  description: string;
  taskKeys: string[];
  canManageStaff: boolean;
  canGrantRoles: boolean;
}

/**
 * Get configuration for a specific role
 */
export function getRoleConfig(roleKey: StaffRoleKey): RoleConfig | null {
  const template = STAFF_ROLE_TEMPLATES.find((t) => t.key === roleKey);
  if (!template) return null;

  return {
    key: template.key as StaffRoleKey,
    roleName: template.roleName,
    department: template.departmentLabel,
    description: template.description,
    taskKeys: template.taskKeys,
    canManageStaff: template.key !== "it_admin",
    canGrantRoles: template.key === "it_admin" || template.key === "hr_manager",
  };
}

/**
 * Get all available roles
 */
export function getAllRoles(): RoleConfig[] {
  return STAFF_ROLE_TEMPLATES.map((template) => ({
    key: template.key as StaffRoleKey,
    roleName: template.roleName,
    department: template.departmentLabel,
    description: template.description,
    taskKeys: template.taskKeys,
    canManageStaff: template.key !== "it_admin",
    canGrantRoles: template.key === "it_admin" || template.key === "hr_manager",
  }));
}

/**
 * Get roles for a specific department
 */
export function getRolesByDepartment(departmentKey: string): RoleConfig[] {
  return STAFF_ROLE_TEMPLATES.filter((t) => t.department === departmentKey).map((template) => ({
    key: template.key as StaffRoleKey,
    roleName: template.roleName,
    department: template.departmentLabel,
    description: template.description,
    taskKeys: template.taskKeys,
    canManageStaff: template.key !== "it_admin",
    canGrantRoles: template.key === "it_admin" || template.key === "hr_manager",
  }));
}

/**
 * Get all available departments
 */
export function getAllDepartments() {
  return STAFF_DEPARTMENTS;
}

/**
 * Get tasks for a specific role
 */
export function getTasksForRole(roleKey: StaffRoleKey): string[] {
  const template = STAFF_ROLE_TEMPLATES.find((t) => t.key === roleKey);
  return template ? [...template.taskKeys] : [];
}

/**
 * Get available tasks (admin tasks)
 */
export function getAvailableTasks() {
  return ADMIN_TASKS.filter((t) => t.key !== "staff"); // Exclude staff management from role tasks
}

/**
 * Check if a role can manage staff
 */
export function canRoleManageStaff(roleKey: StaffRoleKey): boolean {
  return roleKey !== "it_admin";
}

/**
 * Check if a role can grant/revoke roles
 */
export function canRoleGrantRoles(roleKey: StaffRoleKey): boolean {
  return roleKey === "it_admin" || roleKey === "hr_manager";
}

/**
 * Get role restrictions
 */
export function getRoleRestrictions(roleKey: StaffRoleKey): {
  canManageStaff: boolean;
  canGrantRoles: boolean;
  canDeleteRoles: boolean;
  canSuspendStaff: boolean;
  canTerminateStaff: boolean;
} {
  const isSuperAdmin = roleKey === "it_admin";
  const isHR = roleKey === "hr_manager";

  return {
    canManageStaff: isSuperAdmin || isHR,
    canGrantRoles: isSuperAdmin || isHR,
    canDeleteRoles: isSuperAdmin,
    canSuspendStaff: isSuperAdmin || isHR,
    canTerminateStaff: isSuperAdmin,
  };
}

/**
 * Validate if a task can be assigned to a role
 */
export function canTaskBeAssignedToRole(
  taskKey: string,
  roleKey: StaffRoleKey
): boolean {
  // Some tasks can only be assigned to specific roles
  if (taskKey === "staff") {
    // Staff management can only be for HR/Super Admin
    return roleKey === "hr_manager" || roleKey === "it_admin";
  }

  return true;
}

/**
 * Get permissions summary for a role
 */
export function getRolePermissionsSummary(roleKey: StaffRoleKey): string {
  const config = getRoleConfig(roleKey);
  if (!config) return "Unknown role";

  const restrictions = getRoleRestrictions(roleKey);
  const permissions: string[] = [];

  if (restrictions.canManageStaff) permissions.push("Can manage staff");
  if (restrictions.canGrantRoles) permissions.push("Can grant roles");
  if (restrictions.canDeleteRoles) permissions.push("Can delete roles");
  if (restrictions.canSuspendStaff) permissions.push("Can suspend staff");
  if (restrictions.canTerminateStaff) permissions.push("Can terminate staff");

  if (permissions.length === 0) {
    permissions.push("View-only access");
  }

  return permissions.join(", ");
}
