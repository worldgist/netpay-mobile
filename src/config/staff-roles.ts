import { ADMIN_TASKS, type AdminTask } from "@/config/admin-tasks";

export type StaffDepartmentKey =
  | "finance"
  | "operations"
  | "support"
  | "people"
  | "compliance"
  | "marketing"
  | "technology";

export type StaffRoleTemplate = {
  key: string;
  roleName: string;
  department: StaffDepartmentKey;
  departmentLabel: string;
  description: string;
  taskKeys: string[];
};

const task = (...keys: string[]) => {
  const valid = new Set(ADMIN_TASKS.map((entry) => entry.key));
  return Array.from(new Set(["dashboard", ...keys])).filter((key) => valid.has(key));
};

export const STAFF_DEPARTMENTS: Array<{ key: StaffDepartmentKey; label: string }> = [
  { key: "finance", label: "Finance" },
  { key: "operations", label: "Operations" },
  { key: "support", label: "Customer Support" },
  { key: "people", label: "People / HR" },
  { key: "compliance", label: "Compliance" },
  { key: "marketing", label: "Marketing" },
  { key: "technology", label: "Technology" },
];

export const STAFF_ROLE_TEMPLATES: StaffRoleTemplate[] = [
  {
    key: "finance_officer",
    roleName: "Finance Officer",
    department: "finance",
    departmentLabel: "Finance",
    description: "Wallets, ledger, transactions, revenue, and treasury.",
    taskKeys: task(
      "analytics",
      "treasury",
      "wallets",
      "virtual_accounts",
      "ledger",
      "transactions",
      "platform_revenue",
    ),
  },
  {
    key: "treasury_officer",
    roleName: "Treasury Officer",
    department: "finance",
    departmentLabel: "Finance",
    description: "Vendor balances, wallets, and virtual accounts.",
    taskKeys: task("treasury", "wallets", "virtual_accounts", "ledger"),
  },
  {
    key: "vending_manager",
    roleName: "Vending Manager",
    department: "operations",
    departmentLabel: "Operations",
    description: "Airtime, data, electricity, cable, education, betting, and flights.",
    taskKeys: task(
      "airtime",
      "data_plans",
      "electricity",
      "cable_tv",
      "education",
      "betting",
      "flights",
    ),
  },
  {
    key: "provider_manager",
    roleName: "Provider Manager",
    department: "operations",
    departmentLabel: "Operations",
    description: "SMEPLUG, Plustive, and Flutterwave provider consoles.",
    taskKeys: task("smeplug", "plustive", "flutterwave", "treasury"),
  },
  {
    key: "support_agent",
    roleName: "Support Agent",
    department: "support",
    departmentLabel: "Customer Support",
    description: "Live support, customer accounts, and transaction lookup.",
    taskKeys: task("support", "users", "transactions", "notifications"),
  },
  {
    key: "hr_manager",
    roleName: "HR Manager",
    department: "people",
    departmentLabel: "People / HR",
    description: "HR records and customer directory. Staff access is super-admin only.",
    taskKeys: task("hr", "users"),
  },
  {
    key: "compliance_officer",
    roleName: "Compliance Officer",
    department: "compliance",
    departmentLabel: "Compliance",
    description: "Audits, compliance, and deleted accounts.",
    taskKeys: task("compliance", "audits", "deleted_accounts", "users"),
  },
  {
    key: "content_manager",
    roleName: "Content Manager",
    department: "marketing",
    departmentLabel: "Marketing",
    description: "Site content, referrals, and customer messaging.",
    taskKeys: task("content", "referrals", "notifications", "email_notifications"),
  },
  {
    key: "it_admin",
    roleName: "IT Admin",
    department: "technology",
    departmentLabel: "Technology",
    description: "App settings and audits. Cannot add staff or grant super-admin access.",
    taskKeys: task("settings", "audits", "analytics"),
  },
];

export function tasksForRoleName(roleName: string): string[] {
  const match = STAFF_ROLE_TEMPLATES.find(
    (role) => role.roleName.toLowerCase() === roleName.trim().toLowerCase() || role.key === roleName,
  );
  return match ? [...match.taskKeys] : ["dashboard"];
}

export function labelForTask(taskKey: string): string {
  return ADMIN_TASKS.find((entry) => entry.key === taskKey)?.title ?? taskKey;
}

export function groupedAdminTasks(): Array<{ section: string; tasks: AdminTask[] }> {
  const sections: Array<{ section: string; tasks: AdminTask[] }> = [];
  for (const entry of ADMIN_TASKS) {
    if (entry.key === "staff") continue;
    const existing = sections.find((section) => section.section === entry.section);
    if (existing) existing.tasks.push(entry);
    else sections.push({ section: entry.section, tasks: [entry] });
  }
  return sections;
}
