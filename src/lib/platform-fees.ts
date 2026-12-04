/** Platform charge rates. Defaults match current handlers until admin overrides them. */

export const PLATFORM_FEE_SETTING_KEY = "platform_fee_rates";

export type PlatformFeeKind = "percent" | "markup" | "none";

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

export type EditableFeeKey = Exclude<keyof PlatformFeeRates, "transfer_min_ngn" | "funding_min_ngn">;

export type PlatformFeeConfig = {
  key: EditableFeeKey | "data";
  service: string;
  kind: PlatformFeeKind;
  rateKey: keyof PlatformFeeRates | null;
  chargedOn: string;
  notes: string;
  editable: boolean;
};

export const PLATFORM_FEE_CONFIG: PlatformFeeConfig[] = [
  {
    key: "airtime",
    service: "Airtime",
    kind: "percent",
    rateKey: "airtime",
    chargedOn: "Recharge amount",
    notes: "Added on the airtime amount sent to the network. 0% charges face value only.",
    editable: true,
  },
  {
    key: "data",
    service: "Data",
    kind: "markup",
    rateKey: null,
    chargedOn: "Plan selling price minus vendor cost",
    notes: "Not a percentage. Revenue is custom/selling price − vendor cost when that difference is greater than 0. Edit plan prices on Data Plans.",
    editable: false,
  },
  {
    key: "electricity",
    service: "Electricity",
    kind: "percent",
    rateKey: "electricity",
    chargedOn: "Meter / token amount",
    notes: "Added on the token amount. The disco is paid the token amount.",
    editable: true,
  },
  {
    key: "cable",
    service: "Cable TV",
    kind: "percent",
    rateKey: "cable",
    chargedOn: "Bouquet price",
    notes: "Added on the bouquet price. The provider is paid the bouquet amount.",
    editable: true,
  },
  {
    key: "education",
    service: "Education PINs",
    kind: "percent",
    rateKey: "education",
    chargedOn: "WAEC / NECO / JAMB PIN price",
    notes: "Added on the exam PIN price.",
    editable: true,
  },
  {
    key: "betting",
    service: "Betting wallet",
    kind: "percent",
    rateKey: "betting",
    chargedOn: "Funding amount",
    notes: "Added on the betting wallet funding amount.",
    editable: true,
  },
  {
    key: "funding",
    service: "Wallet funding",
    kind: "percent",
    rateKey: "funding",
    chargedOn: "Amount received from the gateway",
    notes: "Taken from the funded amount (net credit = received − fee). Minimum fee also applies.",
    editable: true,
  },
  {
    key: "transfer",
    service: "NetPay transfer",
    kind: "percent",
    rateKey: "transfer",
    chargedOn: "Transfer amount",
    notes: "Added on in-app transfers. A minimum naira fee also applies.",
    editable: true,
  },
];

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
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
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

export function rateToPercentInput(rate: number): string {
  return String(Math.round(rate * 10000) / 100);
}

export function percentInputToRate(value: string): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round((n / 100) * 10000) / 10000;
}

export function formatFeePercent(rate: number | null): string {
  if (rate == null) return "Markup";
  if (rate === 0) return "0%";
  return `${(rate * 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}%`;
}

export function calculatePercentFee(amount: number, rate: number, minimum = 0): number {
  const fee = Math.round(amount * rate * 100) / 100;
  return Math.max(minimum, fee);
}

export function feeOnAmount(rate: number | null, amount: number, minimum = 0): number | null {
  if (rate == null) return null;
  return calculatePercentFee(amount, rate, minimum);
}

export async function loadPlatformFeeRates(
  supabase: { from: (table: string) => any },
): Promise<PlatformFeeRates> {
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

export function feeExample(serviceKey: string, rates: PlatformFeeRates): string {
  const amount = 1000;
  switch (serviceKey) {
    case "airtime": {
      const fee = calculatePercentFee(amount, rates.airtime);
      return `₦1,000 airtime → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount + fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} debit`;
    }
    case "data":
      return "Vendor ₦800, selling ₦950 → ₦150 platform markup";
    case "electricity": {
      const fee = calculatePercentFee(amount, rates.electricity);
      return `₦1,000 token → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount + fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} debit`;
    }
    case "cable": {
      const fee = calculatePercentFee(amount, rates.cable);
      return `₦1,000 bouquet → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount + fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} debit`;
    }
    case "education": {
      const fee = calculatePercentFee(amount, rates.education);
      return `₦1,000 PIN → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount + fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} debit`;
    }
    case "betting": {
      const fee = calculatePercentFee(amount, rates.betting);
      return `₦1,000 funding → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount + fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} debit`;
    }
    case "funding": {
      const fee = calculatePercentFee(amount, rates.funding, rates.funding_min_ngn);
      return `₦1,000 received → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount - fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} net credit`;
    }
    case "transfer": {
      const fee = calculatePercentFee(amount, rates.transfer, rates.transfer_min_ngn);
      return `₦1,000 transfer → ₦${fee.toLocaleString("en-NG", { minimumFractionDigits: 2 })} fee → ₦${(amount + fee).toLocaleString("en-NG", { minimumFractionDigits: 2 })} debit`;
    }
    default:
      return "";
  }
}
