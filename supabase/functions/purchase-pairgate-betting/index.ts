import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { PairgateApiError, purchasePairgateBetting } from "../_shared/pairgate-api.ts";
import { fetchBettingVendingProvider } from "../_shared/vending-settings.ts";
import { debitUserWallet, creditUserWallet, getUserLedgerBalance } from "../_shared/wallet.ts";
import { sendPushNotification } from "../_shared/push-notifications.ts";
import { purchaseReference, queuedUserId } from "../_shared/purchase-queue.ts";
import { runAfterResponse } from "../_shared/run-after-response.ts";
import { calculatePercentFee, loadPlatformFeeRates } from "../_shared/platform-fees.ts";

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, idempotency-key',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing authorization header' }),
        { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const supabase = createClient(supabaseUrl, supabaseKey);

    const token = authHeader.replace('Bearer ', '');
    const replayUserId = queuedUserId(req);
    let user: { id: string };
    if (replayUserId) {
      user = { id: replayUserId };
    } else {
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authUser) {
        return new Response(
          JSON.stringify({ success: false, error: 'Unauthorized' }),
          { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      user = authUser;
    }

    // Parse request body
    let parsedBody: Record<string, unknown> = {};
    try {
      const bodyText = await req.text();
      if (bodyText && bodyText.trim().length > 0) {
        parsedBody = JSON.parse(bodyText);
      }
    } catch (error) {
      console.error('PairGate betting purchase: unable to parse request body:', error);
      return new Response(
        JSON.stringify({ success: false, error: 'Invalid request body' }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const customer_id = parsedBody.customer_id as string;
    const betting_provider = parsedBody.betting_provider as string;
    const vendingProvider = fetchBettingVendingProvider();
    const amount = parsedBody.amount as number;
    const request_id = parsedBody.request_id as string | undefined;

    // Validate required fields
    if (!customer_id || !betting_provider || !amount) {
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: 'Missing required fields: customer_id, betting_provider, and amount are required' 
        }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Validate amount (min ₦100, max ₦100,000)
    if (amount < 100) {
      return new Response(
        JSON.stringify({ success: false, error: 'Amount below minimum (₦100)' }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    if (amount > 100000) {
      return new Response(
        JSON.stringify({ success: false, error: 'Amount above maximum (₦100,000)' }),
        { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Get user balance
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('balance, email')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return new Response(
        JSON.stringify({ success: false, error: 'User profile not found' }),
        { status: 404, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const isDemoUser = profile.email === 'demo@netppay.com';
    const purchaseAmount = Number(amount);
    
    // Demo account IDs that work for testing
    const DEMO_ACCOUNT_IDS = ['1234567890', 'demo123', 'testaccount', '9999999999'];
    const isDemoAccount = DEMO_ACCOUNT_IDS.includes(customer_id.trim());
    
    const feeRates = await loadPlatformFeeRates(supabase);
    const chargeFee = calculatePercentFee(purchaseAmount, feeRates.betting);
    const totalAmount = purchaseAmount + chargeFee;

    const balanceBefore = await getUserLedgerBalance(supabase, user.id);

    // Check balance
    if (balanceBefore < totalAmount) {
      return new Response(
        JSON.stringify({ success: false, error: 'Insufficient balance' }),
        { status: 402, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    const serviceId = betting_provider.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(serviceId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid PairGate betting provider." }),
        { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }
    
    // Generate unique request ID if not provided
    const requestId = request_id || `req_${Date.now()}_${user.id.substring(0, 8)}_${Math.random().toString(36).substring(7)}`;
    if (requestId.length < 8 || requestId.length > 100) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid request reference for PairGate." }),
        { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    // Check for duplicate request_id only for recent transactions (within last 2 minutes)
    if (request_id) {
      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const { data: existingTransaction } = await supabase
        .from('betting_transactions')
        .select('id, created_at')
        .eq('reference', requestId)
        .gte('created_at', twoMinutesAgo)
        .maybeSingle();

      if (existingTransaction) {
        return new Response(
          JSON.stringify({ success: false, error: 'Duplicate request detected. Please wait a moment before trying again.' }),
          { status: 409, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
    }

    const refundWallet = async (reason: string, refSuffix: string) => {
      try {
        await creditUserWallet({
          supabase,
          userId: user.id,
          amount: totalAmount,
          transactionType: 'refund',
          description: `Betting purchase refunded — ${reason}`,
          reference: `${requestId}-${refSuffix}`,
          performedBy: user.id,
        });
      } catch (refundError) {
        console.error(`CRITICAL: ${vendingProvider} betting refund failed; manual reconciliation required.`, {
          refundError,
          userId: user.id,
          requestId,
          amount: totalAmount,
          reason,
        });
      }
    };

    const recordBettingTransaction = async (params: {
      reference: string;
      status: string;
      balanceBeforeValue: number;
      balanceAfterValue: number;
      amount?: number;
      purchaseAmountValue?: number;
      chargeFeeValue?: number;
      metadata?: Record<string, unknown>;
    }) => {
      await supabase.from('betting_transactions').insert({
        user_id: user.id,
        betting_provider,
        account_number: customer_id,
        amount: params.amount ?? totalAmount,
        purchase_amount: params.purchaseAmountValue ?? purchaseAmount,
        charge_fee: params.chargeFeeValue ?? chargeFee,
        balance_before: params.balanceBeforeValue,
        balance_after: params.balanceAfterValue,
        status: params.status,
        reference: params.reference,
        vending_provider: vendingProvider,
        performed_by: user.id,
        ...(params.metadata ? { metadata: params.metadata } : {}),
      });
    };

    // For demo users or demo accounts, return mock successful response
    if (isDemoUser || isDemoAccount) {
      const reference = purchaseReference(req, parsedBody, requestId || `BET-PAIRGATE-${Date.now()}-${user.id.substring(0, 8)}`);

      const debitResult = await debitUserWallet({
        supabase,
        userId: user.id,
        amount: totalAmount,
        transactionType: 'betting_purchase',
        description: `Betting purchase (${vendingProvider}) - ${betting_provider}`,
        reference,
        performedBy: user.id,
        balanceBefore,
        notification: {
          title: 'Betting purchase successful (Demo)',
          message: `₦${purchaseAmount} betting credits purchased via ${vendingProvider}. Reference: ${reference}.`,
        },
      });

      await recordBettingTransaction({
        reference,
        status: 'completed',
        balanceBeforeValue: debitResult.balanceBefore,
        balanceAfterValue: debitResult.balanceAfter,
      });

      runAfterResponse(sendPushNotification(
        supabase,
        user.id,
        'Betting Purchase Successful (Demo)',
        `₦${purchaseAmount.toFixed(2)} betting credits purchased via ${vendingProvider}. Reference: ${reference}.`,
        {
          type: 'betting_purchase',
          reference,
          amount: totalAmount,
          purchase_amount: purchaseAmount,
          charge_fee: chargeFee,
          betting_provider,
          account_number: customer_id,
          status: 'completed',
        }
      ));

      return new Response(
        JSON.stringify({
          success: true,
          data: {
            reference,
            betting_provider,
            account_number: customer_id,
            amount: totalAmount,
            purchase_amount: purchaseAmount,
            charge_fee: chargeFee,
            vending_provider: vendingProvider,
            balance_before: debitResult.balanceBefore,
            balance_after: debitResult.balanceAfter,
            order_id: `DEMO-${Date.now()}`,
            status: 'completed-api',
          },
          message: isDemoUser 
            ? `Betting purchase completed successfully via ${vendingProvider} (Demo User)`
            : `Betting purchase completed successfully via ${vendingProvider} (Demo Account)`,
        }),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    let debitResult: Awaited<ReturnType<typeof debitUserWallet>>;
    try {
      debitResult = await debitUserWallet({
        supabase,
        userId: user.id,
        amount: totalAmount,
        transactionType: 'betting_purchase',
        description: `Betting purchase (pending ${vendingProvider}) - ${betting_provider}`,
        reference: requestId,
        performedBy: user.id,
        balanceBefore,
      });
    } catch (debitError) {
      console.error(`Debit failed before ${vendingProvider} betting purchase:`, debitError);
      return new Response(
        JSON.stringify({
          success: false,
          error: debitError instanceof Error
            ? debitError.message
            : 'Could not debit wallet for betting purchase',
        }),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

      const reference = purchaseReference(req, parsedBody, requestId);
      try {
        const result = await purchasePairgateBetting(
          serviceId,
          customer_id,
          purchaseAmount,
          typeof parsedBody.recipient_name === "string" ? parsedBody.recipient_name : "",
          reference,
        );

        if (!result.status) {
          await refundWallet(result.message || "PairGate rejected the purchase", "PAIRGATE-REF");
          await recordBettingTransaction({
            reference,
            status: "failed",
            balanceBeforeValue: debitResult.balanceBefore,
            balanceAfterValue: debitResult.balanceBefore,
          });
          return new Response(
            JSON.stringify({
              success: false,
              error: result.message || "PairGate could not complete this betting purchase. Your wallet has been refunded.",
              data: { reference, status: "failed", vending_provider: vendingProvider },
            }),
            { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
          );
        }

        if (!result.reference_code?.trim()) {
          throw new Error("PairGate accepted the purchase without returning a transaction reference.");
        }

        await recordBettingTransaction({
          reference,
          status: "completed",
          balanceBeforeValue: debitResult.balanceBefore,
          balanceAfterValue: debitResult.balanceAfter,
          metadata: { provider_reference: result.reference_code },
        });

        runAfterResponse(sendPushNotification(
          supabase,
          user.id,
          "Betting Purchase Successful",
          result.message || `Your ${betting_provider} wallet has been funded. Reference: ${reference}.`,
          {
            type: "betting_purchase",
            reference,
            provider_reference: result.reference_code,
            amount: totalAmount,
            purchase_amount: purchaseAmount,
            charge_fee: chargeFee,
            betting_provider,
            account_number: customer_id,
            customer_name: typeof parsedBody.recipient_name === "string" ? parsedBody.recipient_name : undefined,
            status: "completed",
            vending_provider: vendingProvider,
          },
        ));

        return new Response(
          JSON.stringify({
            success: true,
            status: "completed",
            data: {
              reference,
              provider_reference: result.reference_code,
              betting_provider,
              account_number: customer_id,
              customer_name: typeof parsedBody.recipient_name === "string" ? parsedBody.recipient_name : "",
              amount: purchaseAmount,
              purchase_amount: purchaseAmount,
              charge_fee: chargeFee,
              amount_charged: totalAmount,
              total_amount: totalAmount,
              balance_before: debitResult.balanceBefore,
              balance_after: debitResult.balanceAfter,
              status: "completed",
              transaction_status: "completed",
              vending_provider: vendingProvider,
            },
            message: result.message || "Betting wallet funding submitted to PairGate.",
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
        );
      } catch (pairgateError) {
        console.error("PairGate betting purchase call failed:", pairgateError);
        const isDefinitiveFailure = pairgateError instanceof PairgateApiError &&
          pairgateError.httpStatus !== undefined &&
          pairgateError.httpStatus < 500;

        if (isDefinitiveFailure) {
          await refundWallet(
            pairgateError.message,
            "PAIRGATE-FAIL",
          );
          await recordBettingTransaction({
            reference,
            status: "failed",
            balanceBeforeValue: debitResult.balanceBefore,
            balanceAfterValue: debitResult.balanceBefore,
          });
          return new Response(
            JSON.stringify({
              success: false,
              error: pairgateError.message,
              data: { reference, status: "failed", vending_provider: vendingProvider },
            }),
            { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
          );
        }

        await recordBettingTransaction({
          reference,
          status: "processing",
          balanceBeforeValue: debitResult.balanceBefore,
          balanceAfterValue: debitResult.balanceAfter,
        });
        return new Response(
          JSON.stringify({
            success: true,
            pending: true,
            status: "requires_review",
            data: {
              reference,
              betting_provider,
              account_number: customer_id,
              amount: purchaseAmount,
              purchase_amount: purchaseAmount,
              charge_fee: chargeFee,
              amount_charged: totalAmount,
              balance_before: debitResult.balanceBefore,
              balance_after: debitResult.balanceAfter,
              status: "requires_review",
              transaction_status: "processing",
              vending_provider: vendingProvider,
            },
            message: "We could not confirm the provider response. Check your transactions before retrying.",
          }),
          { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } },
        );
      }
  } catch (error) {
    console.error('PairGate betting purchase error:', error);

    if (error instanceof Error) {
      const errorMessage = error.message.toLowerCase();
      
      // 400 errors
      if (errorMessage.includes('missing_fields') || errorMessage.includes('required parameters missing')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Required parameters missing. Please check your input and try again.' }),
          { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      if (errorMessage.includes('invalid_service_id') || errorMessage.includes('invalid service id')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Invalid betting provider. Please select a valid provider.' }),
          { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      if (errorMessage.includes('below_minimum_amount') || errorMessage.includes('amount below minimum')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Amount below minimum (₦100). Please enter a higher amount.' }),
          { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      if (errorMessage.includes('above_maximum_amount') || errorMessage.includes('amount above maximum')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Amount above maximum (₦100,000). Please enter a lower amount.' }),
          { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      // 402 errors
      if (errorMessage.includes('insufficient_funds') || errorMessage.includes('insufficient wallet balance')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Insufficient wallet balance' }),
          { status: 402, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      // 403 errors
      if (errorMessage.includes('rest_forbidden') || errorMessage.includes('unauthorized access')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Unauthorized access. Please contact support.' }),
          { status: 403, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      // 409 errors
      if (errorMessage.includes('duplicate_request_id') || errorMessage.includes('duplicate request id')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Duplicate request ID. Please try again.' }),
          { status: 409, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
      
      if (errorMessage.includes('duplicate_order') || errorMessage.includes('duplicate order')) {
        return new Response(
          JSON.stringify({ success: false, error: 'Duplicate order detected. Please wait a few minutes before trying again.' }),
          { status: 409, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
    }

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unexpected error occurred',
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
});
