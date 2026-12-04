const PAIRGATE_BASE_URL = "https://pairgate.com/api/v1";

export class PairgateApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = "PairgateApiError";
  }
}

export type PairgateBettingProvider = {
  id: string;
  name: string;
  slug: string;
};

type PairgateEnvelope<T> = {
  code?: number;
  status?: string;
  message?: string;
  data?: T;
};

type PairgateBettingVerification = {
  status: boolean;
  customer_name?: string;
};

type PairgateBettingPurchase = {
  status: boolean;
  message?: string;
  reference_code?: string;
  amount?: number;
  item?: string;
  customer_id?: string;
};

function getPairgateApiKey(): string {
  const apiKey = (
    Deno.env.get("PAIRGATE_API_KEY") ??
    Deno.env.get("pairgate_api_key")
  )?.trim();
  if (!apiKey) {
    throw new PairgateApiError("PairGate is not configured. Please contact support.");
  }
  return apiKey;
}

async function pairgateRequest<T>(
  path: string,
  init: RequestInit = {},
  attempt = 1,
): Promise<T> {
  const response = await fetch(`${PAIRGATE_BASE_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${getPairgateApiKey()}`,
      "Cache-Control": "no-cache",
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout ? AbortSignal.timeout(8_000) : undefined,
  });

  const responseText = await response.text();
  let payload: PairgateEnvelope<T>;
  try {
    payload = JSON.parse(responseText) as PairgateEnvelope<T>;
  } catch {
    throw new PairgateApiError(
      `PairGate returned an invalid response (HTTP ${response.status}).`,
      response.status,
    );
  }

  if (response.status === 429 && attempt < 2) {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    return pairgateRequest<T>(path, init, attempt + 1);
  }

  if (!response.ok || payload.status !== "success" || payload.data === undefined) {
    throw new PairgateApiError(
      payload.message || `PairGate request failed (HTTP ${response.status}).`,
      response.status,
    );
  }

  return payload.data;
}

export async function getPairgateBettingProviders(): Promise<PairgateBettingProvider[]> {
  const providers = await pairgateRequest<unknown>("/providers/bet");
  if (!Array.isArray(providers)) {
    throw new PairgateApiError("PairGate returned an invalid betting provider list.");
  }

  return providers.map((provider) => {
    if (!provider || typeof provider !== "object") {
      throw new PairgateApiError("PairGate returned an invalid betting provider.");
    }
    const candidate = provider as Partial<PairgateBettingProvider>;
    if (
      typeof candidate.id !== "string" ||
      typeof candidate.name !== "string" ||
      candidate.name.trim().length === 0 ||
      typeof candidate.slug !== "string" ||
      !/^[a-z0-9][a-z0-9-]*$/.test(candidate.slug)
    ) {
      throw new PairgateApiError("PairGate returned an invalid betting provider.");
    }
    return {
      id: candidate.id,
      name: candidate.name,
      slug: candidate.slug,
    };
  });
}

export async function getPairgateWalletBalance(): Promise<number> {
  const result = await pairgateRequest<unknown>("/wallet/balance");
  const balanceFields = ["available_balance", "wallet_balance", "balance", "amount"] as const;

  const readBalance = (value: unknown): number | null => {
    if (typeof value === "number" || typeof value === "string") {
      const balance = Number(value);
      return Number.isFinite(balance) && balance >= 0 ? balance : null;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;

    const record = value as Record<string, unknown>;
    for (const field of balanceFields) {
      if (record[field] !== undefined && record[field] !== null) {
        const balance = readBalance(record[field]);
        if (balance !== null) return balance;
      }
    }
    for (const field of ["data", "wallet", "account"] as const) {
      const balance = readBalance(record[field]);
      if (balance !== null) return balance;
    }
    return null;
  };

  const balance = readBalance(result);
  if (balance === null) {
    throw new PairgateApiError("PairGate returned an invalid wallet balance response.");
  }
  return balance;
}

export function verifyPairgateBettingCustomer(
  providerId: string,
  customerId: string,
): Promise<PairgateBettingVerification> {
  return pairgateRequest<PairgateBettingVerification>("/bet/verify", {
    method: "POST",
    body: JSON.stringify({
      provider_id: providerId,
      customer_id: customerId,
    }),
  });
}

export function purchasePairgateBetting(
  providerId: string,
  customerId: string,
  amount: number,
  recipientName: string,
  reference: string,
): Promise<PairgateBettingPurchase> {
  return pairgateRequest<PairgateBettingPurchase>("/bet/purchase", {
    method: "POST",
    body: JSON.stringify({
      provider_id: providerId,
      customer_id: customerId,
      amount,
      recipient_name: recipientName,
      reference,
    }),
  });
}
