export const VENDING_SETTING_KEYS = [
  'airtime_provider',
  'data_provider',
  'cable_provider',
  'electricity_provider',
  'betting_provider',
] as const;

export type VendingProviders = {
  airtime: string;
  data: string;
  cable: string;
  electricity: string;
  betting: string;
};

export const DEFAULT_VENDING_PROVIDERS: VendingProviders = {
  airtime: 'smeplug',
  data: 'smeplug',
  cable: 'mobilenig',
  electricity: 'vtpass',
  betting: 'ebills',
};

export function normalizeVendingProvider(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    return '';
  }

  let normalized = raw.toLowerCase().trim();
  if (normalized === 'ebill' || normalized === 'ebills.africa') {
    normalized = 'ebills';
  }
  if (normalized === 'mobile-nig' || normalized === 'mobile_nig') {
    normalized = 'mobilenig';
  }
  if (normalized === 'vt-pass' || normalized === 'vt_pass') {
    normalized = 'vtpass';
  }
  if (normalized === 'sme-plug' || normalized === 'sme_plug') {
    normalized = 'smeplug';
  }
  if (normalized === 'flutter-wave' || normalized === 'flutter_wave' || normalized === 'flw') {
    normalized = 'flutterwave';
  }
  if (
    normalized === 'plustive' ||
    normalized === 'plustiveimpact' ||
    normalized === 'plustive-impact' ||
    normalized === 'plustive_impact'
  ) {
    normalized = 'plustive';
  }

  return normalized;
}

const RETIRED_BILL_VENDORS = new Set(["ebills", "flutterwave"]);

type BillService = keyof VendingProviders;

export function coerceBillVendingProvider(provider: string, fallback: string, service: BillService = "airtime") {
  const normalized = normalizeVendingProvider(provider);
  if (service === "betting") {
    if (!normalized || normalized === "plustive") return fallback;
    return normalized;
  }
  if (normalized === "plustive" && service !== "airtime" && service !== "data") {
    return "mobilenig";
  }
  if (!normalized || RETIRED_BILL_VENDORS.has(normalized)) return fallback;
  return normalized;
}

export function parseVendingProviders(input: Partial<VendingProviders> | null | undefined): VendingProviders {
  return {
    airtime: coerceBillVendingProvider(input?.airtime || "", DEFAULT_VENDING_PROVIDERS.airtime, "airtime"),
    data: coerceBillVendingProvider(input?.data || "", DEFAULT_VENDING_PROVIDERS.data, "data"),
    cable: coerceBillVendingProvider(input?.cable || "", DEFAULT_VENDING_PROVIDERS.cable, "cable"),
    electricity: coerceBillVendingProvider(input?.electricity || "", DEFAULT_VENDING_PROVIDERS.electricity, "electricity"),
    betting: coerceBillVendingProvider(input?.betting || "", DEFAULT_VENDING_PROVIDERS.betting, "betting"),
  };
}

export function providersFromAppSettingsRows(
  rows: Array<{ setting_key?: string | null; setting_value?: unknown }> | null | undefined,
): VendingProviders {
  let next = { ...DEFAULT_VENDING_PROVIDERS };
  for (const row of rows || []) {
    const key = row.setting_key;
    if (!key || !isVendingSettingKey(key)) continue;
    const patched = patchVendingProviderFromSettingKey(next, key, row.setting_value);
    if (patched) next = patched;
  }
  return next;
}

export function isVendingSettingKey(key: string): boolean {
  return (VENDING_SETTING_KEYS as readonly string[]).includes(key);
}

export function patchVendingProviderFromSettingKey(
  providers: VendingProviders,
  settingKey: string,
  settingValue: unknown,
): VendingProviders | null {
  if (!isVendingSettingKey(settingKey)) {
    return null;
  }

  let rawProvider: string | undefined;
  if (typeof settingValue === 'string') {
    rawProvider = settingValue;
  } else if (settingValue && typeof settingValue === 'object') {
    const obj = settingValue as Record<string, unknown>;
    if (typeof obj.provider === 'string') {
      rawProvider = obj.provider;
    } else if (typeof obj.value === 'string') {
      rawProvider = obj.value;
    }
  }

  const normalized = normalizeVendingProvider(rawProvider);
  if (!normalized) {
    return null;
  }

  switch (settingKey) {
    case 'airtime_provider':
      return { ...providers, airtime: coerceBillVendingProvider(normalized, DEFAULT_VENDING_PROVIDERS.airtime, "airtime") };
    case 'data_provider':
      return { ...providers, data: coerceBillVendingProvider(normalized, DEFAULT_VENDING_PROVIDERS.data, "data") };
    case 'cable_provider':
      return { ...providers, cable: coerceBillVendingProvider(normalized, DEFAULT_VENDING_PROVIDERS.cable, "cable") };
    case 'electricity_provider':
      return { ...providers, electricity: coerceBillVendingProvider(normalized, DEFAULT_VENDING_PROVIDERS.electricity, "electricity") };
    case 'betting_provider':
      return { ...providers, betting: coerceBillVendingProvider(normalized, DEFAULT_VENDING_PROVIDERS.betting, "betting") };
    default:
      return null;
  }
}
