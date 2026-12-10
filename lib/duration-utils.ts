/**
 * Pure duration parsing and expiry calculation utilities safe for both client and server.
 */

/**
 * Extracts duration in days from plan names such as:
 * - "6 Months Access" -> 180
 * - "1 Year Access" -> 365
 * - "30 Days" -> 30
 * - "2 Weeks" -> 14
 * - "Lifetime" / "Unlimited" / "Forever" -> null (never expires)
 */
export function parseDurationDaysFromText(text?: string | null): number | null {
  if (!text) return null;
  const lower = text.toLowerCase().trim();
  if (!lower) return null;

  if (
    lower.includes("lifetime") ||
    lower.includes("forever") ||
    lower.includes("unlimited")
  ) {
    return null;
  }

  // Years: "1 year", "2 years", "1 yr", "1y"
  const yearMatch = lower.match(/(\d+)\s*(?:years?|yrs?|y\b)/i);
  if (yearMatch) {
    const yrs = parseInt(yearMatch[1], 10);
    if (yrs > 0) return yrs * 365;
  }
  if (lower.includes("annual") || lower.includes("1-year") || lower.includes("yearly")) {
    return 365;
  }

  // Months: "6 months", "3 mos", "1 month", "6m"
  const monthMatch = lower.match(/(\d+)\s*(?:months?|mos?|mo\b|m\b)/i);
  if (monthMatch) {
    const mos = parseInt(monthMatch[1], 10);
    if (mos > 0) return mos * 30;
  }
  if (lower.includes("quarter")) {
    return 90;
  }

  // Weeks: "2 weeks", "1 week", "2w"
  const weekMatch = lower.match(/(\d+)\s*(?:weeks?|wks?|w\b)/i);
  if (weekMatch) {
    const wks = parseInt(weekMatch[1], 10);
    if (wks > 0) return wks * 7;
  }

  // Days: "30 days", "7 day", "45d"
  const dayMatch = lower.match(/(\d+)\s*(?:days?|d\b)/i);
  if (dayMatch) {
    const days = parseInt(dayMatch[1], 10);
    if (days > 0) return days;
  }

  return null;
}

/**
 * Computes ISO expiration timestamp from durationDays and start date.
 * Returns null if durationDays is null, undefined, or <= 0 (Lifetime).
 */
export function calculateExpiresAt(
  durationDays?: number | null,
  startDate: Date | string = new Date()
): string | null {
  if (!durationDays || !Number.isFinite(durationDays) || durationDays <= 0) {
    return null;
  }
  const startMs = typeof startDate === "string" ? new Date(startDate).getTime() : startDate.getTime();
  const baseMs = Number.isNaN(startMs) ? Date.now() : startMs;
  return new Date(baseMs + Math.round(durationDays) * 86_400_000).toISOString();
}

export function formatDurationLabel(durationDays?: number | null): string {
  if (!durationDays || durationDays <= 0) return "Lifetime Access";
  if (durationDays === 1) return "1 Day";
  if (durationDays === 7) return "7 Days (1 Week)";
  if (durationDays === 15) return "15 Days";
  if (durationDays === 30) return "30 Days (1 Month)";
  if (durationDays === 90) return "90 Days (3 Months)";
  if (durationDays === 180) return "6 Months (180 Days)";
  if (durationDays === 365) return "1 Year (365 Days)";
  return `${durationDays} Days`;
}

/**
 * Extracts plan name & durationDays for a specific course from a request's
 * stored `course_durations` map OR formatted `course_title` string
 * (e.g. "Detergent Making Workshop (6 Months Access), Soap Making (1 Year Access)").
 */
export function resolvePlanFromRequestData(params: {
  courseDurations?: Record<string, { planId?: string; planName?: string; durationDays?: number | null }> | null;
  courseTitleField?: string | null;
  courseId: string;
  courseTitle?: string | null;
}): { planName: string | null; durationDays: number | null } {
  const { courseDurations, courseTitleField, courseId, courseTitle } = params;

  // 1. Direct structured match from course_durations JSON
  if (courseDurations && typeof courseDurations === "object" && courseDurations[courseId]) {
    const entry = courseDurations[courseId];
    const planName = entry.planName || null;
    const days =
      entry.durationDays !== undefined
        ? entry.durationDays && entry.durationDays > 0
          ? Math.round(entry.durationDays)
          : null
        : parseDurationDaysFromText(planName);
    return { planName, durationDays: days };
  }

  // 2. Parse formatted course_title string (e.g. "Course A (6 Months Access), Course B (1 Year Access)")
  if (courseTitleField && typeof courseTitleField === "string") {
    if (courseTitle) {
      const escapedTitle = courseTitle.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const courseMatch = courseTitleField.match(
        new RegExp(`${escapedTitle}\\s*\\(([^)]+)\\)`, "i")
      );
      if (courseMatch && courseMatch[1]) {
        const planName = courseMatch[1].trim();
        return { planName, durationDays: parseDurationDaysFromText(planName) };
      }
    }

    // Fallback: extract all parenthetical segments if there's a single plan or shared plan
    const parenMatches = Array.from(courseTitleField.matchAll(/\(([^)]+)\)/g)).map((m) =>
      m[1].trim()
    );
    if (parenMatches.length === 1) {
      const planName = parenMatches[0];
      return { planName, durationDays: parseDurationDaysFromText(planName) };
    }
    if (parenMatches.length > 1) {
      const parsedDays = parenMatches
        .map((p) => ({ p, d: parseDurationDaysFromText(p) }))
        .filter((x) => x.d !== null);
      if (parsedDays.length > 0) {
        // Use the longest selected plan if multiple courses were bundled without exact title match
        const best = parsedDays.sort((a, b) => (b.d ?? 0) - (a.d ?? 0))[0];
        return { planName: best.p, durationDays: best.d };
      }
    }
  }

  return { planName: null, durationDays: null };
}
