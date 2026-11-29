import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const LIMIT = 150;

type ProfileRow = { id: string; full_name: string | null; email: string | null };

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!serviceRoleKey) {
      return json({ success: false, error: "Service configuration error" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return json({ success: false, error: "Missing authorization header" }, 401);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await authClient.auth.getUser();

    if (userError || !user) {
      return json({ success: false, error: "Unauthorized" }, 401);
    }

    const { data: isAdmin, error: roleError } = await authClient.rpc("has_role", {
      _user_id: user.id,
      _role: "admin",
    });

    if (roleError) {
      return json({ success: false, error: "Failed to verify permissions" }, 500);
    }

    if (!isAdmin) {
      return json({ success: false, error: "Unauthorized - Admin access required" }, 403);
    }

    const service = createClient(supabaseUrl, serviceRoleKey);

    const [staffRes, aiRes, chatgptRes] = await Promise.all([
      service
        .from("staff_activity_logs")
        .select(
          "id, activity_type, activity_description, target_type, target_id, ip_address, created_at, staff_members(profiles(full_name, email))",
        )
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      service
        .from("ai_chat_audit_logs")
        .select(
          "id, user_id, detected_intent, selected_action_type, selected_action_route, blocked_reason, created_at",
        )
        .order("created_at", { ascending: false })
        .limit(LIMIT),
      service
        .from("chatgpt_integration_audit")
        .select("id, user_id, tool, ip, outcome, reference, created_at")
        .order("created_at", { ascending: false })
        .limit(LIMIT),
    ]);

    const queryError = staffRes.error || aiRes.error || chatgptRes.error;
    if (queryError) {
      console.error("fetch-admin-audits query error:", queryError);
      return json({ success: false, error: "Failed to fetch audit logs" }, 500);
    }

    const userIds = [
      ...new Set(
        [...(aiRes.data ?? []), ...(chatgptRes.data ?? [])]
          .map((row) => row.user_id)
          .filter((id): id is string => Boolean(id)),
      ),
    ];

    const profilesById = new Map<string, ProfileRow>();
    if (userIds.length > 0) {
      const { data: profiles } = await service
        .from("profiles")
        .select("id, full_name, email")
        .in("id", userIds);
      for (const profile of profiles ?? []) {
        profilesById.set(profile.id, profile);
      }
    }

    const labelFor = (userId: string | null) => {
      if (!userId) return "Unknown user";
      const profile = profilesById.get(userId);
      return profile?.full_name || profile?.email || userId;
    };

    const staff = (staffRes.data ?? []).map((row) => {
      const member = Array.isArray(row.staff_members) ? row.staff_members[0] : row.staff_members;
      const profile = member && (Array.isArray(member.profiles) ? member.profiles[0] : member.profiles);
      return {
        id: row.id,
        actor: profile?.full_name || profile?.email || "Staff member",
        action: row.activity_type,
        detail: row.activity_description,
        target: row.target_type || "",
        reference: row.target_id || "",
        ip: row.ip_address || "",
        createdAt: row.created_at,
      };
    });

    const ai = (aiRes.data ?? []).map((row) => ({
      id: row.id,
      actor: labelFor(row.user_id),
      action: row.selected_action_type || row.detected_intent || "chat",
      detail: row.blocked_reason
        ? `Blocked: ${row.blocked_reason}`
        : row.selected_action_route || row.detected_intent || "Allowed",
      target: row.selected_action_route || "",
      reference: "",
      ip: "",
      createdAt: row.created_at,
    }));

    const chatgpt = (chatgptRes.data ?? []).map((row) => ({
      id: row.id,
      actor: labelFor(row.user_id),
      action: row.tool,
      detail: row.outcome,
      target: "",
      reference: row.reference || "",
      ip: row.ip || "",
      createdAt: row.created_at,
    }));

    return json({ success: true, staff, ai, chatgpt });
  } catch (error) {
    console.error("fetch-admin-audits error:", error);
    return json({ success: false, error: "Internal server error" }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
