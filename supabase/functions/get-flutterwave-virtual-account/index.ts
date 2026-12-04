import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { flutterwaveFetch } from "../_shared/flutterwave-http.ts";
import { getFlutterwaveSecretKeyFromEnv } from "../_shared/flutterwave-secrets.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FLUTTERWAVE_BANK_CODE = "FLW";
const FLUTTERWAVE_BUSINESS_ID = "flutterwave";

function resolveFlutterwaveBankName(account: Record<string, unknown>): string {
  const candidates = [
    account.bank_name,
    account.bankName,
    account.bank,
    account.note,
  ];
  for (const candidate of candidates) {
    const raw = String(candidate || "").trim();
    if (!raw) continue;
    const noteMatch = raw.match(
      /(?:to\s+(?:this\s+)?)?((?:WEMA|STERLING|PALMPAY|ACCESS|GTBANK|GTB|UBA|ZENITH|FIDELITY|FIRST|FCMB|UNION|POLARIS|STANBIC)[\w\s]*BANK(?:\s+PLC)?)/i,
    );
    const source = noteMatch?.[1] || raw;
    const key = source.replace(/_/g, " ").replace(/\s+/g, " ").toUpperCase();
    if (key.includes("WEMA")) return "Wema Bank";
    if (key.includes("STERLING")) return "Sterling Bank";
    if (key.includes("PALMPAY")) return "PalmPay";
    if (key.includes("FLUTTERWAVE") || key === "FLW") continue;
    if (/PLEASE\s+MAKE/i.test(source)) continue;
    return source.replace(/\b\w/g, (char) => char.toUpperCase());
  }
  return "Wema Bank";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      throw new Error("No authorization header");
    }

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser(authHeader.replace("Bearer ", ""));

    if (authError || !user) {
      throw new Error("Unauthorized");
    }

    const { data: savedNinRow } = await supabase
      .from("user_nin")
      .select("nin")
      .eq("user_id", user.id)
      .maybeSingle();

    const body = await req.json().catch(() => ({}));
    const { email, name, phoneNumber, bvn, nin, identityType, identityNumber } = body;

    const { data: existingAccount, error: existingAccountError } = await supabase
      .from("virtual_accounts")
      .select("account_number, bank_name, account_name, bank_code, tracking_reference")
      .eq("user_id", user.id)
      .eq("provider", "flutterwave")
      .eq("bank_code", FLUTTERWAVE_BANK_CODE)
      .maybeSingle();

    if (existingAccountError) {
      console.error("Failed to load existing Flutterwave virtual account:", existingAccountError);
      throw new Error("Could not check your existing account. Please try again.");
    }

    if (existingAccount && String(existingAccount.account_number || "").replace(/\D/g, "").length >= 10) {
      return new Response(
        JSON.stringify({
          success: true,
          data: existingAccount,
          existing: true,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!email || !name || !phoneNumber) {
      throw new Error("Missing required parameters");
    }

    const inferredType = bvn ? "bvn" : (nin || savedNinRow?.nin ? "nin" : "");
    const resolvedType = String(identityType || inferredType).toLowerCase();
    if (resolvedType !== "nin" && resolvedType !== "bvn") {
      throw new Error("Identity type must be NIN or BVN");
    }

    const identityInput = identityNumber || (resolvedType === "bvn" ? bvn : nin || savedNinRow?.nin);
    const identityValue = typeof identityInput === "string" ? identityInput.trim() : "";
    if (!/^\d{11}$/.test(identityValue)) {
      throw new Error(`${resolvedType.toUpperCase()} must be 11 digits`);
    }

    const secretKey = getFlutterwaveSecretKeyFromEnv();
    if (!secretKey) {
      throw new Error("FLUTTERWAVE_SECRET_KEY is not configured in Supabase Edge Function secrets");
    }

    const nameParts = String(name).trim().split(/\s+/).filter(Boolean);
    const firstname = nameParts[0] || "User";
    const lastname = nameParts.slice(1).join(" ") || firstname;
    const phoneDigits = String(phoneNumber).replace(/\D/g, "");
    const phonenumber = phoneDigits.length > 10 ? phoneDigits.slice(-10) : phoneDigits;
    const txRef = `netpay-v2-${user.id.slice(0, 8)}-${Date.now()}`;

    const requestBody = {
      email,
      tx_ref: txRef,
      phonenumber,
      is_permanent: true,
      firstname,
      lastname,
      narration: "NetPay Wallet Funding",
      ...(resolvedType === "bvn" ? { bvn: identityValue } : { nin: identityValue }),
    };

    console.log("Creating Flutterwave virtual account:", { tx_ref: txRef });

    const flutterwaveResponse = await flutterwaveFetch(secretKey, "/virtual-account-numbers", {
      method: "POST",
      body: JSON.stringify(requestBody),
    });

    const flutterwaveData = await flutterwaveResponse.json();
    console.log("Flutterwave response status:", flutterwaveResponse.status);

    if (!flutterwaveResponse.ok || flutterwaveData.status !== "success" || !flutterwaveData.data) {
      const errorMsg =
        flutterwaveData.message ||
        flutterwaveData.data?.response_message ||
        "Failed to create Flutterwave virtual account";
      console.error("Flutterwave API error:", errorMsg);
      throw new Error(errorMsg);
    }

    const account = flutterwaveData.data;
    const accountNumber = String(account.account_number || "").trim();
    const providerAccountName = [account.account_name, account.accountName].find(
      (value: unknown): value is string => typeof value === "string" && Boolean(value.trim()),
    );
    const accountName = String(providerAccountName || `${firstname} ${lastname}`).trim();
    if (accountNumber.replace(/\D/g, "").length < 10 || !accountName) {
      throw new Error("Flutterwave returned incomplete virtual account details");
    }
    const bankName = resolveFlutterwaveBankName(account);
    const trackingReference = txRef;

    const { error: upsertError } = await supabase.from("virtual_accounts").upsert(
      {
        user_id: user.id,
        business_id: FLUTTERWAVE_BUSINESS_ID,
        bank_code: FLUTTERWAVE_BANK_CODE,
        bank_name: bankName,
        account_number: accountNumber,
        account_name: accountName,
        tracking_reference: trackingReference,
        nin: resolvedType === "nin" ? identityValue : null,
        bvn: resolvedType === "bvn" ? identityValue : null,
        provider: "flutterwave",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,bank_code" },
    );

    if (upsertError) {
      console.error("Failed to store Flutterwave virtual account:", upsertError);
      throw new Error("Virtual account created but could not be saved");
    }

    if (resolvedType === "nin") {
      const { error: ninUpsertError } = await supabase.from("user_nin").upsert(
        {
          user_id: user.id,
          nin: identityValue,
          provider: "flutterwave",
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (ninUpsertError) {
        console.warn("Virtual account saved but failed to store user NIN:", ninUpsertError);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          account_number: accountNumber,
          bank_name: bankName,
          account_name: accountName,
          bank_code: FLUTTERWAVE_BANK_CODE,
          tracking_reference: trackingReference,
        },
        existing: false,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
  } catch (error) {
    console.error("Get Flutterwave virtual account error:", error);
    const errorMessage = error instanceof Error ? error.message : "An unknown error occurred";
    return new Response(
      JSON.stringify({
        success: false,
        error: errorMessage,
      }),
      {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  }
});
