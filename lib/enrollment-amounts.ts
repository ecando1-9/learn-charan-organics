export function splitAmountEvenly(totalAmount: number, count: number) {
  if (count <= 0) return [];

  const total = Math.max(0, Math.round(totalAmount));
  const base = Math.floor(total / count);
  const remainder = total % count;

  return Array.from({ length: count }, (_, index) => base + (index < remainder ? 1 : 0));
}

export function isUnpaidCashfreePendingRequest(row: {
  status?: string | null;
  payment_gateway?: string | null;
  upi_id?: string | null;
  gateway_payment_id?: string | null;
}): boolean {
  if ((row.status ?? "") !== "pending") return false;
  const isCashfree =
    row.payment_gateway === "cashfree" ||
    (typeof row.upi_id === "string" && row.upi_id.toLowerCase().includes("cashfree"));
  return isCashfree && !row.gateway_payment_id;
}

/**
 * Matches server reuse cutoff (20m Cashfree order expiry - 3m safety buffer = 17m).
 * While within this window, UI displays "Continue Payment"; afterward it reverts to "Enroll".
 */
export const ACTIVE_CASHFREE_REUSE_WINDOW_MS = 17 * 60 * 1000;

export function getActiveCashfreeExpiryIso(row: {
  status?: string | null;
  payment_gateway?: string | null;
  upi_id?: string | null;
  gateway_payment_id?: string | null;
  requested_at?: string | null;
}): string | null {
  if (!isUnpaidCashfreePendingRequest(row) || !row.requested_at) return null;
  const createdMs = new Date(row.requested_at).getTime();
  if (Number.isNaN(createdMs)) return null;
  const expiresMs = createdMs + ACTIVE_CASHFREE_REUSE_WINDOW_MS;
  if (expiresMs <= Date.now()) return null;
  return new Date(expiresMs).toISOString();
}

/**
 * Always preserves the exact per-enrollment snapshot price (`amount_paid_inr`) paid
 * by the student, even if the course price is later increased or decreased.
 * Only falls back to the approved request snapshot when `amount_paid_inr` is missing.
 */
export function resolveSnapshotPaidAmount(
  enrollmentAmountPaid: unknown,
  approvedRequestFallback?: number | null
): number {
  const hasSnapshot = enrollmentAmountPaid !== null && enrollmentAmountPaid !== undefined;
  const rawPaid = hasSnapshot ? Number(enrollmentAmountPaid) : null;
  const fallback =
    approvedRequestFallback !== null &&
    approvedRequestFallback !== undefined &&
    Number.isFinite(Number(approvedRequestFallback))
      ? Number(approvedRequestFallback)
      : null;

  if (rawPaid !== null && Number.isFinite(rawPaid) && (rawPaid > 0 || !fallback)) {
    return rawPaid;
  }
  return fallback ?? 0;
}

export function allocateCourseAmounts({
  courseIds,
  totalAmount,
  coursePrices,
  selectedAll = false,
}: {
  courseIds: string[];
  totalAmount: number;
  coursePrices: Map<string, number>;
  selectedAll?: boolean;
}) {
  const uniqueCourseIds = Array.from(new Set(courseIds.filter(Boolean)));
  const total = Math.max(0, Math.round(totalAmount));
  const amounts = new Map<string, number>();

  if (uniqueCourseIds.length === 0) {
    return amounts;
  }

  // Single-course order: ALWAYS use the exact amount the student paid, never live course price
  if (uniqueCourseIds.length === 1) {
    amounts.set(uniqueCourseIds[0], total);
    return amounts;
  }

  const prices = uniqueCourseIds.map((id) => Math.max(0, Math.round(coursePrices.get(id) ?? 0)));
  const priceTotal = prices.reduce((sum, price) => sum + price, 0);

  if (!selectedAll && priceTotal > 0 && priceTotal === total) {
    uniqueCourseIds.forEach((id, index) => amounts.set(id, prices[index]));
    return amounts;
  }

  if (!selectedAll && priceTotal > 0) {
    let allocated = 0;
    uniqueCourseIds.forEach((id, index) => {
      const isLast = index === uniqueCourseIds.length - 1;
      const amount = isLast ? total - allocated : Math.round((total * prices[index]) / priceTotal);
      allocated += amount;
      amounts.set(id, Math.max(0, amount));
    });
    return amounts;
  }

  splitAmountEvenly(total, uniqueCourseIds.length).forEach((amount, index) => {
    amounts.set(uniqueCourseIds[index], amount);
  });

  return amounts;
}
