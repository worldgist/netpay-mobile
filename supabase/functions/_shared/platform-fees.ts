import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export const PLATFORM_FEE_SETTING_KEY = "platform_fee_rates";

export type PlatformFeeRates = {
  airtime: number;
  electricity: number;
  cable: number;
  education: number;
  betting: number;
  funding: number;
  transfer: number;
  transfer_min_ngn: number;
  funding_min_ngn: number;
};

export const DEFAULT_PLATFORM_FEE_RATES: PlatformFeeRates = {
  airtime: 0,
  electricity: 0.1,
  cable: 0.02,
  education: 0.07,
  betting: 0.1,
  funding: 0.05,
  transfer: 0.05,
  transfer_min_ngn: 10,
  funding_min_ngn: 10,
};

function clampRate(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  if (n > 1) return Math.min(n / 100, 1);
  return Math.min(n, 1);
}

function clampMoney(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.round(n * 100) / 100;
}

export function parsePlatformFeeRates(raw: unknown): PlatformFeeRates {
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  return {
    airtime: clampRate(source.airtime, DEFAULT_PLATFORM_FEE_RATES.airtime),
    electricity: clampRate(source.electricity, DEFAULT_PLATFORM_FEE_RATES.electricity),
    cable: clampRate(source.cable, DEFAULT_PLATFORM_FEE_RATES.cable),
    education: clampRate(source.education, DEFAULT_PLATFORM_FEE_RATES.education),
    betting: clampRate(source.betting, DEFAULT_PLATFORM_FEE_RATES.betting),
    funding: clampRate(source.funding, DEFAULT_PLATFORM_FEE_RATES.funding),
    transfer: clampRate(source.transfer, DEFAULT_PLATFORM_FEE_RATES.transfer),
    transfer_min_ngn: clampMoney(source.transfer_min_ngn, DEFAULT_PLATFORM_FEE_RATES.transfer_min_ngn),
    funding_min_ngn: clampMoney(source.funding_min_ngn, DEFAULT_PLATFORM_FEE_RATES.funding_min_ngn),
  };
}

export function calculatePercentFee(amount: number, rate: number, minimum = 0): number {
  const fee = Math.round(amount * rate * 100) / 100;
  return Math.max(minimum, fee);
}

export async function loadPlatformFeeRates(supabase: SupabaseClient): Promise<PlatformFeeRates> {
  const { data, error } = await supabase
    .from("app_settings")
    .select("setting_value")
    .eq("setting_key", PLATFORM_FEE_SETTING_KEY)
    .maybeSingle();

  if (error || !data?.setting_value) {
    return { ...DEFAULT_PLATFORM_FEE_RATES };
  }
  return parsePlatformFeeRates(data.setting_value);
}
