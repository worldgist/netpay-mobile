export type CanonicalAirtimeNetwork = "MTN" | "AIRTEL" | "GLO" | "9MOBILE";
export type AirtimeVendingProvider = "smeplug" | "mobilenig" | "plustive";

export const CANONICAL_AIRTIME_NETWORKS: CanonicalAirtimeNetwork[] = [
  "MTN",
  "AIRTEL",
  "GLO",
  "9MOBILE",
];

export const CANONICAL_AIRTIME_LABELS: Record<CanonicalAirtimeNetwork, string> = {
  MTN: "MTN",
  AIRTEL: "Airtel",
  GLO: "Glo",
  "9MOBILE": "9Mobile",
};

export const VENDOR_AIRTIME_API_CODES: Record<
  AirtimeVendingProvider,
  Record<CanonicalAirtimeNetwork, string>
> = {
  smeplug: { MTN: "1", AIRTEL: "2", "9MOBILE": "3", GLO: "4" },
  mobilenig: { MTN: "BAD", AIRTEL: "BAA", GLO: "BAB", "9MOBILE": "BAC" },
  plustive: { MTN: "", AIRTEL: "", GLO: "", "9MOBILE": "" },
};

const OTHER_VENDOR_CODES = new Set(["1", "2", "3", "4", "BAD", "BAA", "BAB", "BAC"]);

export function normalizeAirtimeNetworkKey(name: string): CanonicalAirtimeNetwork | null {
  const key = name.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!key) return null;
  if (key.includes("MTN")) return "MTN";
  if (key.includes("AIRTEL")) return "AIRTEL";
  if (key.includes("GLO") && !key.includes("GOOGLE")) return "GLO";
  if (key.includes("9MOBILE") || key.includes("ETISALAT") || key === "T2") return "9MOBILE";
  return null;
}

export function isCanonicalAirtimeNetwork(name: string): boolean {
  return normalizeAirtimeNetworkKey(name) !== null;
}

function scoreProviderRow(
  row: { network_name: string; api_code: string },
  network: CanonicalAirtimeNetwork,
  vendor: AirtimeVendingProvider,
): number {
  const code = String(row.api_code || "").trim().toUpperCase();
  const expected = VENDOR_AIRTIME_API_CODES[vendor][network]?.toUpperCase();
  if (expected && code === expected) return 4;
  if (vendor === "plustive" && code && !OTHER_VENDOR_CODES.has(code)) return 3;
  if (expected && code && code !== expected && Object.values(VENDOR_AIRTIME_API_CODES[vendor]).some((value) => value.toUpperCase() === code)) {
    return 0;
  }
  const label = CANONICAL_AIRTIME_LABELS[network].toUpperCase();
  if (row.network_name.trim().toUpperCase() === label) return 2;
  return 1;
}

export type CanonicalDataNetworkOption = {
  id: string;
  name: string;
  network_id: string;
};

export function pickCanonicalDataNetworks(
  rows: CanonicalDataNetworkOption[],
  vendor: AirtimeVendingProvider,
): CanonicalDataNetworkOption[] {
  const byKey = new Map<CanonicalAirtimeNetwork, CanonicalDataNetworkOption>();

  for (const row of rows) {
    const key = normalizeAirtimeNetworkKey(row.name);
    if (!key) continue;
    const expected = VENDOR_AIRTIME_API_CODES[vendor][key];
    const code = String(row.network_id || row.id || "").trim();
    const current = byKey.get(key);
    const score = expected && code === expected ? 2 : 1;
    if (!current || score > 1) {
      byKey.set(key, row);
    }
  }

  return CANONICAL_AIRTIME_NETWORKS.map((key) => {
    const existing = byKey.get(key);
    const fallbackId = VENDOR_AIRTIME_API_CODES[vendor][key] || key;
    const vendorName =
      vendor === "mobilenig"
        ? key
        : CANONICAL_AIRTIME_LABELS[key];

    if (vendor === "smeplug" && existing) {
      return {
        id: existing.id,
        name: CANONICAL_AIRTIME_LABELS[key],
        network_id: existing.network_id || existing.id,
      };
    }

    return {
      id: existing?.id || fallbackId,
      name: vendorName,
      network_id: existing?.network_id || fallbackId,
    };
  });
}

export function pickCanonicalAirtimeProviders<T extends { network_name: string; api_code: string }>(
  rows: T[],
  vendor: AirtimeVendingProvider,
): T[] {
  const picked = new Map<CanonicalAirtimeNetwork, T>();

  for (const row of rows) {
    const network = normalizeAirtimeNetworkKey(row.network_name);
    if (!network) continue;
    const current = picked.get(network);
    if (!current || scoreProviderRow(row, network, vendor) > scoreProviderRow(current, network, vendor)) {
      picked.set(network, row);
    }
  }

  return CANONICAL_AIRTIME_NETWORKS.map((network) => picked.get(network)).filter(
    (row): row is T => Boolean(row),
  );
}
