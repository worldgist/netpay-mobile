import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  getFlutterwaveSecretKeyOptional,
  payFlutterwaveBill,
  resolveFlutterwaveServiceBillCodes,
} from "../_shared/flutterwave-bills.ts";
import { creditUserWallet, debitUserWallet } from "../_shared/wallet.ts";
import { sendPushNotification } from "../_shared/push-notifications.ts";
import { extractElectricityToken, sendElectricityReceiptEmail } from "../_shared/electricity-receipt-email.ts";
import { runAfterResponse } from "../_shared/run-after-response.ts";
import { purchaseReference, queuedUserId } from "../_shared/purchase-queue.ts";
import { calculatePercentFee, loadPlatformFeeRates } from "../_shared/platform-fees.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export async function handlePurchase(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    if (!getFlutterwaveSecretKeyOptional()) {
      return new Response(JSON.stringify({ success: false, error: "Flutterwave credentials are not configured" }), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const token = authHeader.replace("Bearer ", "");
    const replayUserId = queuedUserId(req);
    let user: { id: string };
    if (replayUserId) {
      user = { id: replayUserId };
    } else {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authUser) {
        return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
          status: 401,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      user = authUser;
    }

    const body = await req.json();
    const meter_number = String(body?.meter_number || "").trim();
    const provider = String(body?.provider || "").trim().toUpperCase();
    const meter_type = String(body?.meter_type || "prepaid").trim().toLowerCase();
    const amount = Number(body?.amount || 0);
    const customer_name = String(body?.customer_name || "").trim();
    const customer_address = String(body?.customer_address || "").trim();
    const itemCodeOverride = String(body?.variation_id || body?.api_code || "").trim() || undefined;

    if (!meter_number || !provider || !Number.isFinite(amount) || amount <= 0) {
      return new Response(JSON.stringify({
        success: false,
        error: "meter_number, provider, and amount are required",
      }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("balance, email, full_name")
      .eq("id", user.id)
      .single();

    if (!profile) {
      return new Response(JSON.stringify({ success: false, error: "User profile not found" }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const feeRates = await loadPlatformFeeRates(supabase);
    const purchaseAmount = Math.round(amount);
    const chargeFee = calculatePercentFee(purchaseAmount, feeRates.electricity);
    const totalAmount = purchaseAmount + chargeFee;
    const balanceBefore = Number(profile.balance) || 0;
    const isDemoUser = profile.email === "demo@netppay.com";
    const reference = purchaseReference(req, body, `ELEC-FLW-${Date.now()}-${user.id.slice(0, 8)}`);

    if (!isDemoUser && balanceBefore < totalAmount) {
      return new Response(JSON.stringify({ success: false, error: "Insufficient balance" }), {
        status: 200,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    let debitResult: Awaited<ReturnType<typeof debitUserWallet>> | null = null;
    if (!isDemoUser) {
      debitResult = await debitUserWallet({
        supabase,
        userId: user.id,
        amount: totalAmount,
        transactionType: "electricity_purchase",
        description: `Electricity purchase (Flutterwave) — ${provider} ${meter_type}`,
        reference,
        performedBy: user.id,
        balanceBefore,
      });
    }

    let paymentResult = { success: true, reference, vendorResponse: { demo: true } };

    if (!isDemoUser) {
      const networkKey = `${provider}_${meter_type.toUpperCase()}`;
      const { billerCode, itemCode } = await resolveFlutterwaveServiceBillCodes({
        service: "ELECTRICITY",
        network: networkKey,
        itemCodeOverride,
      });

      paymentResult = await payFlutterwaveBill({
        billerCode,
        itemCode,
        customerId: meter_number,
        amount: purchaseAmount,
        reference,
      });

      if (!paymentResult.success) {
        if (debitResult) {
          await creditUserWallet({
            supabase,
            userId: user.id,
            amount: totalAmount,
            transactionType: "refund",
            description: `Electricity refund — ${paymentResult.error || "provider failed"}`,
            reference: `${reference}-REF`,
            performedBy: user.id,
          });
        }

        return new Response(JSON.stringify({
          success: false,
          error: paymentResult.error || "Flutterwave electricity purchase failed",
        }), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    }

    const electricityToken = extractElectricityToken(paymentResult.vendorResponse);

    await supabase.from("electricity_transactions").insert({
      user_id: user.id,
      amount: totalAmount,
      purchase_amount: purchaseAmount,
      charge_fee: chargeFee,
      balance_before: debitResult?.balanceBefore ?? balanceBefore,
      balance_after: debitResult?.balanceAfter ?? balanceBefore - totalAmount,
      meter_number,
      provider,
      meter_type,
      customer_name,
      token: electricityToken || null,
      status: "completed",
      reference: paymentResult.reference || reference,
      performed_by: user.id,
    });

    if (!isDemoUser) {
      const receiptReference = paymentResult.reference || reference;
      const receiptBefore = debitResult?.balanceBefore ?? balanceBefore;
      const receiptAfter = debitResult?.balanceAfter ?? balanceBefore - totalAmount;
      runAfterResponse((async () => {
        await sendPushNotification(
          supabase,
          user.id,
          "Electricity Purchase Successful",
          `₦${purchaseAmount.toFixed(2)} electricity token purchased for meter ${meter_number}.`,
          { type: "electricity_purchase", reference, token: electricityToken || undefined },
        );
        await sendElectricityReceiptEmail({
          email: profile.email || user.email,
          fullName: profile.full_name,
          provider,
          token: electricityToken,
          amount: totalAmount,
          purchaseAmount,
          chargeFee,
          meterNumber: meter_number,
          meterType: meter_type,
          customerName: customer_name,
          customerAddress: customer_address,
          reference: receiptReference,
          balanceBefore: receiptBefore,
          balanceAfter: receiptAfter,
        });
      })());
    }

    return new Response(JSON.stringify({
      success: true,
      data: {
        reference: paymentResult.reference || reference,
        meter_number,
        provider,
        meter_type,
        amount: purchaseAmount,
        total_amount: totalAmount,
        vendor: "flutterwave",
        customer_name,
        customer_address,
      },
      message: "Electricity purchased successfully via Flutterwave",
    }), {
      status: 200,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("purchase-flutterwave-electricity error:", error);
    return new Response(JSON.stringify({
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }), {
      status: 500,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    });
  }
}
