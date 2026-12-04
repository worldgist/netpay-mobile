function firstPositive(...values: unknown[]): number {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function differsFromCost(amount: number, cost: number): boolean {
  return amount > 0 && (cost <= 0 || Math.abs(amount - cost) > 0.009);
}

/**
 * Amount the customer is charged.
 * Admin Custom Price is what the customer pays. Fall back to User Price, then catalog.
 */
export function dataPlanUserCharge(plan: Record<string, unknown> | null | undefined): number {
  if (!plan) return 0;
  const user = firstPositive(plan.user_price);
  const custom = firstPositive(plan.custom_price);
  const original = firstPositive(plan.original_price);
  const vendor = firstPositive(plan.vendor_price);
  const catalog = firstPositive(plan.price);
  const cost = vendor || original;

  if (custom) return custom;
  if (user && differsFromCost(user, cost)) return user;
  if (user) return user;
  if (differsFromCost(catalog, cost)) return catalog;
  return catalog || original || vendor || 0;
}

/** Amount paid to the vendor for this plan. */
export function dataPlanVendorCost(plan: Record<string, unknown> | null | undefined): number {
  if (!plan) return 0;
  return firstPositive(plan.vendor_price, plan.original_price, plan.price);
}
