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

/** Amount the customer is charged: Custom Price first, then User Price, then catalog. */
export function dataPlanUserCharge(plan: {
  user_price?: number | null;
  custom_price?: number | null;
  original_price?: number | null;
  vendor_price?: number | null;
  price?: number | null;
}): number {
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
