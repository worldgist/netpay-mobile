import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  corsHeaders,
  createServiceClient,
  errorResponse,
  jsonResponse,
  requireAdmin,
} from "../_shared/admin-auth.ts";

const TASK_KEYS = new Set([
  "dashboard",
  "analytics",
  "treasury",
  "wallets",
  "virtual_accounts",
  "ledger",
  "transactions",
  "platform_revenue",
  "airtime",
  "data_plans",
  "electricity",
  "cable_tv",
  "education",
  "betting",
  "flights",
  "smeplug",
  "plustive",
  "flutterwave",
  "users",
  "deleted_accounts",
  "referrals",
  "hr",
  "support",
  "notifications",
  "email_notifications",
  "audits",
  "compliance",
  "content",
  "settings",
]);

async function requireSuperAdmin(supabase: ReturnType<typeof createServiceClient>, adminId: string) {
  const { data: staffRow } = await supabase
    .from("staff_members")
    .select("id")
    .eq("user_id", adminId)
    .maybeSingle();
  if (staffRow) {
    throw new Error("Unauthorized: Only a super admin can manage staff");
  }
}

function randomEmployeeId() {
  return `EMP-${crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
}

async function findAuthUserIdByEmail(email: string): Promise<string | null> {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const res = await fetch(`${url}/auth/v1/admin/users?email=${encodeURIComponent(email)}`, {
    headers: { Authorization: `Bearer ${key}`, apikey: key },
  });
  if (!res.ok) return null;
  const json = await res.json();
  const users = Array.isArray(json?.users) ? json.users : json?.id ? [json] : [];
  const match = users.find((user: { email?: string }) => user.email?.toLowerCase() === email);
  return match?.id ?? null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createServiceClient();
    const admin = await requireAdmin(req, supabase);
    await requireSuperAdmin(supabase, admin.id);

    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "").trim();

    if (action === "create" || action === "update") {
      const email = String(body?.email || "").trim().toLowerCase();
      const fullName = String(body?.full_name || "").trim();
      const password = String(body?.password || "").trim();
      const staffRoleId = String(body?.staff_role_id || "").trim();
      const notes = String(body?.notes || "").trim() || null;
      const hireDate = String(body?.hire_date || "").trim() || new Date().toISOString().slice(0, 10);
      let employeeId = String(body?.employee_id || "").trim() || randomEmployeeId();
      const staffId = String(body?.staff_id || "").trim();

      if (!staffRoleId) throw new Error("Role is required");

      const { data: role, error: roleError } = await supabase
        .from("staff_roles")
        .select("id, department_id, role_name")
        .eq("id", staffRoleId)
        .maybeSingle();
      if (roleError || !role) throw new Error("Invalid staff role");

      let userId = String(body?.user_id || "").trim();

      if (action === "create") {
        if (!email) throw new Error("Email is required");
        const { data: existingProfile } = await supabase
          .from("profiles")
          .select("id, email, full_name")
          .ilike("email", email)
          .maybeSingle();

        if (existingProfile?.id) {
          userId = existingProfile.id;
        } else {
          const existingAuthId = await findAuthUserIdByEmail(email);
          if (existingAuthId) {
            userId = existingAuthId;
          } else {
            const { data: created, error: createError } = await supabase.auth.admin.createUser({
              email,
              password: password || `${crypto.randomUUID().slice(0, 10)}Aa1!`,
              email_confirm: true,
              user_metadata: { full_name: fullName || email.split("@")[0] },
            });
            if (createError || !created.user) {
              throw new Error(createError?.message || "Unable to create staff account");
            }
            userId = created.user.id;
          }
          await supabase.from("profiles").upsert({
            id: userId,
            email,
            full_name: fullName || existingProfile?.full_name || email.split("@")[0],
            status: "active",
          }, { onConflict: "id" });
        }

        const { data: alreadyStaff } = await supabase
          .from("staff_members")
          .select("id")
          .eq("user_id", userId)
          .maybeSingle();
        if (alreadyStaff) throw new Error("This user is already a staff member");

        const { data: staff, error: insertError } = await supabase
          .from("staff_members")
          .insert({
            user_id: userId,
            staff_role_id: staffRoleId,
            employee_id: employeeId,
            department_id: role.department_id,
            hire_date: hireDate,
            notes,
            employment_status: "active",
          })
          .select("*")
          .single();
        if (insertError) throw new Error(insertError.message);

        await supabase.from("user_roles").upsert(
          { user_id: userId, role: "admin" },
          { onConflict: "user_id,role" },
        );

        return jsonResponse({
          success: true,
          message: `Staff added as ${role.role_name}`,
          data: staff,
        });
      }

      if (!staffId) throw new Error("staff_id is required");
      const { data: staff, error: updateError } = await supabase
        .from("staff_members")
        .update({
          staff_role_id: staffRoleId,
          department_id: role.department_id,
          hire_date: hireDate,
          notes,
          ...(body?.employee_id ? { employee_id: employeeId } : {}),
        })
        .eq("id", staffId)
        .select("*")
        .single();
      if (updateError) throw new Error(updateError.message);

      return jsonResponse({ success: true, message: "Staff updated", data: staff });
    }

    if (action === "set-status") {
      const staffId = String(body?.staff_id || "").trim();
      const status = String(body?.employment_status || "").trim();
      if (!staffId) throw new Error("staff_id is required");
      if (!["active", "on_leave", "suspended", "terminated"].includes(status)) {
        throw new Error("Invalid employment status");
      }
      const { data, error } = await supabase
        .from("staff_members")
        .update({ employment_status: status })
        .eq("id", staffId)
        .select("id, user_id, employment_status")
        .single();
      if (error) throw new Error(error.message);

      if (status === "suspended" || status === "terminated") {
        await supabase.from("admin_task_assignments").delete().eq("user_id", data.user_id);
        await supabase.from("user_roles").delete().eq("user_id", data.user_id).eq("role", "admin");
      } else if (status === "active") {
        await supabase.from("user_roles").upsert(
          { user_id: data.user_id, role: "admin" },
          { onConflict: "user_id,role" },
        );
        const { data: member } = await supabase
          .from("staff_members")
          .select("staff_role_id")
          .eq("id", staffId)
          .maybeSingle();
        if (member?.staff_role_id) {
          await supabase.rpc("resync_admin_tasks_for_role", { p_role_id: member.staff_role_id });
        }
      }

      return jsonResponse({ success: true, message: `Status set to ${status}`, data });
    }

    if (action === "delete") {
      const staffId = String(body?.staff_id || "").trim();
      if (!staffId) throw new Error("staff_id is required");
      const { data: member } = await supabase
        .from("staff_members")
        .select("user_id")
        .eq("id", staffId)
        .maybeSingle();
      if (!member) throw new Error("Staff member not found");

      await supabase.from("admin_task_assignments").delete().eq("user_id", member.user_id);
      await supabase.from("user_roles").delete().eq("user_id", member.user_id).eq("role", "admin");
      const { error } = await supabase.from("staff_members").delete().eq("id", staffId);
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, message: "Staff member removed" });
    }

    if (action === "assign-role-tasks") {
      const roleId = String(body?.staff_role_id || "").trim();
      if (!roleId) throw new Error("staff_role_id is required");
      const requested = Array.isArray(body?.task_keys) ? body.task_keys : [];
      const taskKeys = Array.from(
        new Set(
          requested
            .filter((key: unknown): key is string => typeof key === "string")
            .map((key: string) => key.trim())
            .filter((key: string) => TASK_KEYS.has(key) && key !== "staff"),
        ),
      );
      if (!taskKeys.includes("dashboard")) taskKeys.unshift("dashboard");

      await supabase.from("staff_role_task_assignments").delete().eq("staff_role_id", roleId);
      if (taskKeys.length) {
        const { error } = await supabase.from("staff_role_task_assignments").insert(
          taskKeys.map((task_key) => ({ staff_role_id: roleId, task_key })),
        );
        if (error) throw new Error(error.message);
      }
      await supabase.rpc("resync_admin_tasks_for_role", { p_role_id: roleId });
      return jsonResponse({ success: true, message: "Role features updated", data: { task_keys: taskKeys } });
    }

    throw new Error("Unknown action");
  } catch (error) {
    console.error("admin-manage-staff error:", error);
    return errorResponse(error);
  }
});
