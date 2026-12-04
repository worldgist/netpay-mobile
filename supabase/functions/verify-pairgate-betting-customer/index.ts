import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PairgateApiError, verifyPairgateBettingCustomer } from "../_shared/pairgate-api.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing authorization header" }),
        { status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized" }),
        { status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", user.id)
      .maybeSingle();
    const isDemoUser = profile?.email === "demo@netppay.com";
    const demoAccountIds = ["1234567890", "demo123", "testaccount", "9999999999"];

    let parsedBody: Record<string, unknown>;
    try {
      parsedBody = await req.json();
      if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) {
        throw new Error("Request body must be an object");
      }
    } catch (error) {
      console.error("PairGate betting verification: unable to parse request body:", error);
      return new Response(
        JSON.stringify({ success: false, error: "Invalid request body" }),
        { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    const customerIdValue = parsedBody.customer_id ?? parsedBody.account_id ?? parsedBody.account_number;
    const providerValue = parsedBody.betting_provider;
    if (typeof customerIdValue !== "string" || !customerIdValue.trim()) {
      return new Response(
        JSON.stringify({ success: false, error: "customer_id (Account ID / User ID) is required" }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }
    if (typeof providerValue !== "string" || !providerValue.trim()) {
      return new Response(
        JSON.stringify({ success: false, error: "betting_provider is required" }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    const customerId = customerIdValue.trim();
    const bettingProvider = providerValue.trim();
    const serviceId = bettingProvider.toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(serviceId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid PairGate betting provider." }),
        { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    if (isDemoUser && demoAccountIds.includes(customerId)) {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            customer_name: `Demo Customer - ${bettingProvider}`,
            customer_username: customerId,
            customer_email_address: `demo${customerId}@example.com`,
            customer_phone_number: "08012345678",
            minimum_amount: 100,
            maximum_amount: 100000,
            status: "active",
            customer_id: customerId,
            account_number: customerId,
            service_name: bettingProvider.toUpperCase(),
            service_id: serviceId,
            betting_provider: bettingProvider.toUpperCase(),
            vending_provider: "pairgate",
          },
        }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }

    try {
      const verification = await verifyPairgateBettingCustomer(serviceId, customerId);
      if (!verification.status) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "PairGate could not verify this betting account. Check the provider and account ID.",
            errorType: "invalid_customer",
            details: { betting_provider: bettingProvider, service_id: serviceId },
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            customer_name: verification.customer_name ?? "",
            status: "active",
            minimum_amount: 100,
            maximum_amount: 100000,
            customer_id: customerId,
            account_number: customerId,
            service_name: bettingProvider,
            service_id: serviceId,
            betting_provider: bettingProvider.toUpperCase(),
            vending_provider: "pairgate",
          },
        }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    } catch (error) {
      console.error("PairGate betting verification error:", error);
      return new Response(
        JSON.stringify({
          success: false,
          error: error instanceof PairgateApiError
            ? error.message
            : "PairGate account verification failed. Please try again.",
          errorType: "verification_error",
          details: { betting_provider: bettingProvider, service_id: serviceId },
        }),
        { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
      );
    }
  } catch (error) {
    console.error("PairGate betting verification error:", error);
    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Unexpected error",
      }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
    );
  }
});
