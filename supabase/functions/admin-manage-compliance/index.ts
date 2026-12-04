import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  corsHeaders,
  createServiceClient,
  errorResponse,
  jsonResponse,
  requireAdmin,
} from "../_shared/admin-auth.ts";

const CASE_CATEGORIES = new Set(["aml", "fraud", "kyc", "ndpr", "account_review", "sar", "other"]);
const CASE_STATUSES = new Set(["open", "investigating", "escalated", "resolved", "closed"]);
const SEVERITIES = new Set(["low", "medium", "high", "critical"]);
const INCIDENT_STATUSES = new Set(["open", "contained", "resolved"]);

function maskId(value: string | null | undefined) {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length < 4) return digits ? "••••" : null;
  return `••••${digits.slice(-4)}`;
}

function caseNumber() {
  return `CMP-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}

async function logAction(
  supabase: ReturnType<typeof createServiceClient>,
  actorId: string,
  action: string,
  detail: string,
  targetUserId?: string | null,
  caseId?: string | null,
) {
  await supabase.from("compliance_action_logs").insert({
    actor_id: actorId,
    action,
    detail,
    target_user_id: targetUserId || null,
    case_id: caseId || null,
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createServiceClient();
    const admin = await requireAdmin(req, supabase);
    const body = await req.json().catch(() => ({}));
    const action = String(body?.action || "summary").trim();

    if (action === "summary") {
      const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
      const [
        suspended,
        pendingDeletes,
        openCases,
        investigating,
        openIncidents,
        ninRows,
        recentActions,
      ] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }).eq("status", "suspended"),
        supabase.from("deleted_accounts").select("id", { count: "exact", head: true }).in("status", ["pending", "processing"]),
        supabase.from("compliance_cases").select("id", { count: "exact", head: true }).in("status", ["open", "investigating", "escalated"]),
        supabase.from("compliance_cases").select("id", { count: "exact", head: true }).eq("status", "investigating"),
        supabase.from("compliance_incidents").select("id", { count: "exact", head: true }).in("status", ["open", "contained"]),
        supabase.from("user_nin").select("id", { count: "exact", head: true }),
        supabase.from("compliance_action_logs").select("id", { count: "exact", head: true }).gte("created_at", since),
      ]);

      return jsonResponse({
        success: true,
        data: {
          suspended_accounts: suspended.count || 0,
          pending_deletions: pendingDeletes.count || 0,
          open_cases: openCases.count || 0,
          investigating_cases: investigating.count || 0,
          open_incidents: openIncidents.count || 0,
          kyc_nin_on_file: ninRows.count || 0,
          actions_90d: recentActions.count || 0,
        },
      });
    }

    if (action === "list-cases") {
      const status = String(body?.status || "").trim();
      let query = supabase.from("compliance_cases").select("*").order("created_at", { ascending: false }).limit(200);
      if (status && CASE_STATUSES.has(status)) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw new Error(error.message);

      const userIds = Array.from(new Set((data || []).map((row) => row.user_id).filter(Boolean)));
      const { data: profiles } = userIds.length
        ? await supabase.from("profiles").select("id, full_name, email, phone, status").in("id", userIds)
        : { data: [] as Array<{ id: string; full_name: string | null; email: string | null; phone: string | null; status: string }> };

      const profileMap = new Map((profiles || []).map((row) => [row.id, row]));
      return jsonResponse({
        success: true,
        data: (data || []).map((row) => ({
          ...row,
          user: row.user_id ? profileMap.get(row.user_id) || null : null,
        })),
      });
    }

    if (action === "create-case") {
      const title = String(body?.title || "").trim();
      const category = String(body?.category || "account_review").trim();
      const severity = String(body?.severity || "medium").trim();
      const source = String(body?.source || "manual").trim();
      const relatedReference = String(body?.related_reference || "").trim() || null;
      const email = String(body?.email || "").trim().toLowerCase();
      const note = String(body?.note || "").trim();
      if (!title) throw new Error("Case title is required");
      if (!CASE_CATEGORIES.has(category)) throw new Error("Invalid category");
      if (!SEVERITIES.has(severity)) throw new Error("Invalid severity");

      let userId: string | null = String(body?.user_id || "").trim() || null;
      if (!userId && email) {
        const { data: profile } = await supabase.from("profiles").select("id").ilike("email", email).maybeSingle();
        if (!profile?.id) throw new Error("No customer found with that email");
        userId = profile.id;
      }

      const { data: created, error } = await supabase
        .from("compliance_cases")
        .insert({
          case_number: caseNumber(),
          user_id: userId,
          title,
          category,
          severity,
          status: "open",
          source,
          related_reference: relatedReference,
          opened_by: admin.id,
          assigned_to: admin.id,
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      if (note) {
        await supabase.from("compliance_case_notes").insert({
          case_id: created.id,
          author_id: admin.id,
          note,
        });
      }
      await logAction(supabase, admin.id, "case_opened", `${created.case_number}: ${title}`, userId, created.id);
      return jsonResponse({ success: true, message: "Case opened", data: created });
    }

    if (action === "update-case") {
      const caseId = String(body?.case_id || "").trim();
      if (!caseId) throw new Error("case_id is required");
      const status = String(body?.status || "").trim();
      const severity = String(body?.severity || "").trim();
      const resolution = String(body?.resolution || "").trim();
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (status) {
        if (!CASE_STATUSES.has(status)) throw new Error("Invalid status");
        updates.status = status;
        if (status === "resolved" || status === "closed") updates.closed_at = new Date().toISOString();
      }
      if (severity) {
        if (!SEVERITIES.has(severity)) throw new Error("Invalid severity");
        updates.severity = severity;
      }
      if (resolution) updates.resolution = resolution;

      const { data, error } = await supabase.from("compliance_cases").update(updates).eq("id", caseId).select("*").single();
      if (error) throw new Error(error.message);
      await logAction(
        supabase,
        admin.id,
        "case_updated",
        `${data.case_number} → ${data.status}`,
        data.user_id,
        data.id,
      );
      return jsonResponse({ success: true, message: "Case updated", data });
    }

    if (action === "list-notes") {
      const caseId = String(body?.case_id || "").trim();
      if (!caseId) throw new Error("case_id is required");
      const { data, error } = await supabase
        .from("compliance_case_notes")
        .select("*")
        .eq("case_id", caseId)
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, data: data || [] });
    }

    if (action === "add-note") {
      const caseId = String(body?.case_id || "").trim();
      const note = String(body?.note || "").trim();
      if (!caseId || !note) throw new Error("case_id and note are required");
      const { data, error } = await supabase
        .from("compliance_case_notes")
        .insert({ case_id: caseId, author_id: admin.id, note })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await supabase.from("compliance_cases").update({ updated_at: new Date().toISOString() }).eq("id", caseId);
      await logAction(supabase, admin.id, "case_note", note.slice(0, 180), null, caseId);
      return jsonResponse({ success: true, message: "Note added", data });
    }

    if (action === "list-incidents") {
      const { data, error } = await supabase
        .from("compliance_incidents")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, data: data || [] });
    }

    if (action === "create-incident") {
      const title = String(body?.title || "").trim();
      const severity = String(body?.severity || "medium").trim();
      const details = String(body?.details || "").trim();
      const systemsImpacted = String(body?.systems_impacted || "").trim() || null;
      const actionTaken = String(body?.action_taken || "").trim() || null;
      if (!title) throw new Error("Incident title is required");
      if (!SEVERITIES.has(severity)) throw new Error("Invalid severity");
      const { data, error } = await supabase
        .from("compliance_incidents")
        .insert({
          title,
          severity,
          details,
          systems_impacted: systemsImpacted,
          action_taken: actionTaken,
          reported_by: admin.id,
          status: "open",
        })
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await logAction(supabase, admin.id, "incident_logged", `${severity}: ${title}`);
      return jsonResponse({ success: true, message: "Incident logged", data });
    }

    if (action === "update-incident") {
      const incidentId = String(body?.incident_id || "").trim();
      const status = String(body?.status || "").trim();
      const actionTaken = String(body?.action_taken || "").trim();
      if (!incidentId) throw new Error("incident_id is required");
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (status) {
        if (!INCIDENT_STATUSES.has(status)) throw new Error("Invalid incident status");
        updates.status = status;
      }
      if (actionTaken) updates.action_taken = actionTaken;
      const { data, error } = await supabase
        .from("compliance_incidents")
        .update(updates)
        .eq("id", incidentId)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await logAction(supabase, admin.id, "incident_updated", `${data.title} → ${data.status}`);
      return jsonResponse({ success: true, message: "Incident updated", data });
    }

    if (action === "set-account-status") {
      const userId = String(body?.user_id || "").trim();
      const status = String(body?.status || "").trim();
      const reason = String(body?.reason || "").trim();
      const caseId = String(body?.case_id || "").trim() || null;
      if (!userId) throw new Error("user_id is required");
      if (status !== "active" && status !== "suspended") throw new Error("Status must be active or suspended");
      if (!reason) throw new Error("Reason is required");

      const profileUpdate = status === "active" ? { status, pin_failed_attempts: 0 } : { status };
      const { error } = await supabase.from("profiles").update(profileUpdate).eq("id", userId);
      if (error) throw new Error(error.message);

      if (caseId) {
        await supabase.from("compliance_case_notes").insert({
          case_id: caseId,
          author_id: admin.id,
          note: `Account ${status}. Reason: ${reason}`,
        });
      }
      await logAction(
        supabase,
        admin.id,
        status === "suspended" ? "account_frozen" : "account_reactivated",
        reason,
        userId,
        caseId,
      );
      return jsonResponse({
        success: true,
        message: status === "suspended" ? "Account frozen" : "Account reactivated",
        data: { userId, status },
      });
    }

    if (action === "watchlist") {
      const [{ data: suspended }, { data: deletions }, { data: cases }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, email, phone, status, updated_at")
          .eq("status", "suspended")
          .order("updated_at", { ascending: false })
          .limit(50),
        supabase
          .from("deleted_accounts")
          .select("id, user_id, full_name, email, phone, status, deletion_reason, requested_at")
          .in("status", ["pending", "processing"])
          .order("requested_at", { ascending: false })
          .limit(50),
        supabase
          .from("compliance_cases")
          .select("id, case_number, title, category, severity, status, user_id, created_at")
          .in("status", ["open", "investigating", "escalated"])
          .order("created_at", { ascending: false })
          .limit(50),
      ]);
      return jsonResponse({
        success: true,
        data: {
          suspended: suspended || [],
          deletions: deletions || [],
          open_cases: cases || [],
        },
      });
    }

    if (action === "list-kyc") {
      const search = String(body?.search || "").trim().replace(/[%(),]/g, "").slice(0, 80);
      let profileQuery = supabase
        .from("profiles")
        .select("id, full_name, email, phone, status, created_at")
        .order("created_at", { ascending: false })
        .limit(80);
      if (search) {
        profileQuery = profileQuery.or(`email.ilike.%${search}%,full_name.ilike.%${search}%,phone.ilike.%${search}%`);
      }
      const { data: profiles, error } = await profileQuery;
      if (error) throw new Error(error.message);
      const ids = (profiles || []).map((row) => row.id);
      const [{ data: ninRows }, { data: vaRows }] = await Promise.all([
        ids.length
          ? supabase.from("user_nin").select("user_id, nin, verified_at").in("user_id", ids)
          : Promise.resolve({ data: [] as Array<{ user_id: string; nin: string; verified_at: string | null }> }),
        ids.length
          ? supabase.from("virtual_accounts").select("user_id, bvn, nin").in("user_id", ids)
          : Promise.resolve({ data: [] as Array<{ user_id: string; bvn: string | null; nin: string | null }> }),
      ]);
      const ninMap = new Map((ninRows || []).map((row) => [row.user_id, row]));
      const vaMap = new Map((vaRows || []).map((row) => [row.user_id, row]));
      return jsonResponse({
        success: true,
        data: (profiles || []).map((profile) => {
          const nin = ninMap.get(profile.id);
          const va = vaMap.get(profile.id);
          return {
            ...profile,
            has_nin: Boolean(nin?.nin || va?.nin),
            nin_last4: maskId(nin?.nin || va?.nin),
            nin_verified_at: nin?.verified_at || null,
            has_bvn: Boolean(va?.bvn),
            bvn_last4: maskId(va?.bvn),
          };
        }),
      });
    }

    if (action === "list-policies") {
      const { data, error } = await supabase
        .from("compliance_policies")
        .select("*")
        .eq("is_active", true)
        .order("name");
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, data: data || [] });
    }

    if (action === "upsert-policy") {
      const id = String(body?.id || "").trim();
      const name = String(body?.name || "").trim();
      const version = String(body?.version || "").trim();
      const bodyText = String(body?.body || "").trim();
      if (!id) throw new Error("id is required");
      if (!name || !bodyText) throw new Error("Name and body are required");
      const { data, error } = await supabase
        .from("compliance_policies")
        .update({
          name,
          version: version || "v1.0",
          body: bodyText,
          updated_by: admin.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);
      await logAction(supabase, admin.id, "policy_updated", `${data.name} ${data.version}`);
      return jsonResponse({ success: true, message: "Policy updated", data });
    }

    if (action === "list-actions") {
      const { data, error } = await supabase
        .from("compliance_action_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return jsonResponse({ success: true, data: data || [] });
    }

    throw new Error("Unknown action");
  } catch (error) {
    console.error("admin-manage-compliance error:", error);
    return errorResponse(error);
  }
});
