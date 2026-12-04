import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.42.0";
import { creditUserWallet } from "../_shared/wallet.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type ApplyReferralPayload = {
  referral_code?: string | null;
  referred_user_id?: string | null;
  referred_email?: string | null;
  referred_phone?: string | null;
};

const normalize = (value?: string | null) => (value ? value.trim() : "");

const sanitizePhone = (value?: string | null) => {
  const cleaned = value ? value.replace(/[^0-9]/g, "") : "";
  return cleaned || null;
};

function uuidPrefixFromCode(code: string): string {
  const upper = code.toUpperCase().trim();
  const segment = upper.startsWith("REF-") ? upper.slice(4) : upper;
  return segment.replace(/[^A-F0-9]/gi, "").slice(0, 8).toLowerCase();
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ success: false, error: "Method not allowed" }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }

  try {
    const payload = (await req.json()) as ApplyReferralPayload;
    const referralCodeRaw = normalize(payload.referral_code);
    const referredUserId = normalize(payload.referred_user_id);
    const referredEmail = normalize(payload.referred_email);
    const referredPhone = sanitizePhone(payload.referred_phone);

    if (!referralCodeRaw) {
      return new Response(
        JSON.stringify({ success: false, error: "Referral code is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!referredUserId) {
      return new Response(
        JSON.stringify({ success: false, error: "Referred user id is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Supabase environment variables are not configured");
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const authorization = req.headers.get("Authorization");
    const accessToken = authorization?.replace(/^Bearer\s+/i, "");

    if (!accessToken) {
      return new Response(
        JSON.stringify({ success: false, error: "Authentication is required" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: authenticatedUser, error: authError } = await supabase.auth.getUser(accessToken);
    if (authError || !authenticatedUser.user || authenticatedUser.user.id !== referredUserId) {
      return new Response(
        JSON.stringify({ success: false, error: "You can only apply a referral to your own account" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const normalizedCode = referralCodeRaw.toUpperCase();

    let referrerId: string | null = null;

    const { data: byStoredCode } = await supabase
      .from("profiles")
      .select("id")
      .ilike("referral_code", normalizedCode)
      .maybeSingle();
    if (byStoredCode?.id) {
      referrerId = byStoredCode.id;
    }

    if (!referrerId) {
      const { data: rpcId, error: referrerError } = await supabase
        .rpc("find_referrer_by_referral_code", { code: normalizedCode });
      if (referrerError) {
        console.warn("find_referrer_by_referral_code failed:", referrerError);
      } else if (typeof rpcId === "string" && rpcId) {
        referrerId = rpcId;
      }
    }

    if (!referrerId) {
      const prefix = uuidPrefixFromCode(normalizedCode);
      if (prefix.length >= 8) {
        const { data: byGeneratedCode } = await supabase
          .from("profiles")
          .select("id")
          .ilike("referral_code", `REF-${prefix}`)
          .maybeSingle();
        if (byGeneratedCode?.id) referrerId = byGeneratedCode.id;
      }
    }

    if (!referrerId) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid referral code" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (referrerId === referredUserId) {
      return new Response(
        JSON.stringify({ success: false, error: "You cannot use your own referral code" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    await supabase.from("profiles").upsert(
      {
        id: referredUserId,
        email: referredEmail || authenticatedUser.user.email || null,
        phone: referredPhone,
        status: "active",
      },
      { onConflict: "id", ignoreDuplicates: true },
    );

    const { data: existingReferrals, error: existingReferralError } = await supabase
      .from("referrals")
      .select("id, referrer_id, referral_code, referrer_reward_paid, reward_amount, status")
      .eq("referred_id", referredUserId)
      .order("created_at", { ascending: true });

    if (existingReferralError) {
      throw new Error("Unable to check whether this signup was already referred");
    }

    if (existingReferrals?.some((existing) => existing.referrer_id !== referrerId)) {
      return new Response(
        JSON.stringify({ success: false, error: "This account already has a referral code applied" }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const existingReferral = existingReferrals?.find((existing) => existing.referrer_reward_paid)
      ?? existingReferrals?.[0]
      ?? null;
    let referral = existingReferral;
    let finalReferralCode = existingReferral?.referral_code ?? `${normalizedCode}:${referredUserId.slice(0, 8).toUpperCase()}`;

    if (!referral) {
      let insertResult = await supabase
        .from("referrals")
        .insert({
          referrer_id: referrerId,
          referred_id: referredUserId,
          referral_code: finalReferralCode,
          referred_email: referredEmail || null,
          referred_phone: referredPhone,
          status: "pending",
        })
        .select("id, referrer_id, referral_code, referrer_reward_paid, reward_amount, status")
        .maybeSingle();

      if (insertResult.error?.code === "23505") {
        finalReferralCode = `${normalizedCode}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        insertResult = await supabase
          .from("referrals")
          .insert({
            referrer_id: referrerId,
            referred_id: referredUserId,
            referral_code: finalReferralCode,
            referred_email: referredEmail || null,
            referred_phone: referredPhone,
            status: "pending",
          })
          .select("id, referrer_id, referral_code, referrer_reward_paid, reward_amount, status")
          .maybeSingle();
      }

      if (insertResult.error) {
        console.error("Error inserting referral record:", insertResult.error);
        throw new Error(insertResult.error.message || "Failed to record referral");
      }

      referral = insertResult.data;
      if (!referral) {
        throw new Error("Referral record was not created");
      }
    }

    const { data: settings } = await supabase
      .from("referral_settings")
      .select("referrer_reward, reward_amount, is_active")
      .maybeSingle();

    const envReward = Number(Deno.env.get("REFERRAL_REWARD_AMOUNT") ?? "200");
    const rewardAmount = Number(
      settings?.referrer_reward ?? settings?.reward_amount ?? (Number.isFinite(envReward) ? envReward : 200),
    );
    const programActive = settings?.is_active !== false;

    if (programActive && rewardAmount > 0 && !referral.referrer_reward_paid) {
      try {
        await creditUserWallet({
          supabase,
          userId: referrerId,
          amount: rewardAmount,
          transactionType: "credit",
          description: `Referral bonus for code: ${normalizedCode}`,
          reference: `REF_BONUS_${referral.id.replace(/-/g, "").slice(0, 16)}`,
        });

        const { error: referralUpdateError } = await supabase
          .from("referrals")
          .update({
            reward_amount: rewardAmount,
            referrer_reward_paid: true,
            status: "completed",
            completed_at: new Date().toISOString(),
          })
          .eq("id", referral.id);

        if (referralUpdateError) {
          console.error("Referral bonus credited but status update failed:", referralUpdateError);
        } else {
          referral.referrer_reward_paid = true;
          referral.status = "completed";
        }
      } catch (creditError) {
        console.error("Referral bonus credit failed; referral row was kept:", creditError);
      }
    }

    try {
      await supabase.auth.admin.updateUserById(referredUserId, {
        user_metadata: {
          referred_by: referrerId,
          referral_code_used: normalizedCode,
        },
      });
    } catch (metaError) {
      console.warn("Failed to update user metadata with referral info:", metaError);
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          referrer_id: referrerId,
          referral_code: finalReferralCode,
          already_applied: Boolean(existingReferral),
          reward_amount: rewardAmount,
          referrer_reward_paid: Boolean(referral.referrer_reward_paid),
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("apply-referral-code error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
