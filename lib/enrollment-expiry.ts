import {
  calculateExpiresAt,
  formatDurationLabel,
  parseDurationDaysFromText,
  resolvePlanFromRequestData,
} from "@/lib/duration-utils";

export {
  calculateExpiresAt,
  formatDurationLabel,
  parseDurationDaysFromText,
  resolvePlanFromRequestData,
};

function getNodeModules(): { fs: any; path: any } | null {
  try {
    if (typeof process === "undefined" || !process.versions?.node) {
      return null;
    }
    // Use dynamic require so Edge/browser bundlers do not statically import Node built-ins
    const req = eval("require") as NodeRequire;
    return { fs: req("fs"), path: req("path") };
  } catch {
    return null;
  }
}

function getStoreFilePath(filename: string): string | null {
  const mods = getNodeModules();
  if (!mods) return null;
  return mods.path.join(process.cwd(), "data", filename);
}

const EXPIRIES_FILENAME = "enrollment-expiries.json";
const PRE_DURATIONS_FILENAME = "pre-enrollment-durations.json";
const PRE_META_FILENAME = "pre-enrollment-meta.json";
const REQUEST_DURATIONS_FILENAME = "request-durations.json";

// String value = ISO expiry timestamp; null = explicit Lifetime override; missing key = not yet stored
type ExpiryMap = Record<string, string | null>;
type PreDurationMap = Record<string, number | null>;
type PreMetaEntry = {
  utrNumber?: string;
  amountInr?: number;
  note?: string;
  updatedAt: string;
};
type PreMetaMap = Record<string, PreMetaEntry>;
type RequestDurationMap = Record<
  string,
  Record<string, { planId?: string; planName?: string; durationDays?: number | null }>
>;

function readJsonMap<T extends Record<string, any>>(filename: string): T {
  try {
    const mods = getNodeModules();
    const filePath = getStoreFilePath(filename);
    if (mods && filePath && mods.fs.existsSync(filePath)) {
      const raw = mods.fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed as T;
      }
    }
  } catch {
    // ignore read error
  }
  return {} as T;
}

function writeJsonMap(filename: string, data: Record<string, any>) {
  try {
    const mods = getNodeModules();
    const filePath = getStoreFilePath(filename);
    if (!mods || !filePath) return;
    const dir = mods.path.dirname(filePath);
    if (!mods.fs.existsSync(dir)) {
      mods.fs.mkdirSync(dir, { recursive: true });
    }
    mods.fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  } catch {
    // ignore fs error on read-only environments
  }
}

export function saveEnrollmentExpiryFallback(
  userId: string,
  courseIds: string[],
  expiresAt: string | null
) {
  if (!userId || !courseIds.length) return;
  const map = readJsonMap<ExpiryMap>(EXPIRIES_FILENAME);
  for (const courseId of courseIds) {
    const key = `${userId}:${courseId}`;
    map[key] = expiresAt;
  }
  writeJsonMap(EXPIRIES_FILENAME, map);
}

export function clearEnrollmentExpiryFallback(userId: string, courseIds: string[]) {
  if (!userId || !courseIds.length) return;
  const map = readJsonMap<ExpiryMap>(EXPIRIES_FILENAME);
  for (const courseId of courseIds) {
    delete map[`${userId}:${courseId}`];
  }
  writeJsonMap(EXPIRIES_FILENAME, map);
}

export function getEffectiveEnrollmentExpiry(enrollment?: {
  user_id?: string | null;
  course_id?: string | null;
  expires_at?: string | null;
} | null): string | null {
  if (!enrollment) return null;
  // Prefer DB column whenever present on the row
  if (enrollment.expires_at !== undefined) {
    return enrollment.expires_at || null;
  }
  // Fallback when DB column expires_at hasn't been migrated yet
  if (enrollment.user_id && enrollment.course_id) {
    const map = readJsonMap<ExpiryMap>(EXPIRIES_FILENAME);
    return map[`${enrollment.user_id}:${enrollment.course_id}`] || null;
  }
  return null;
}

export function isEnrollmentExpired(enrollment?: {
  status?: string | null;
  user_id?: string | null;
  course_id?: string | null;
  expires_at?: string | null;
} | null): boolean {
  if (!enrollment) return false;
  if (enrollment.status === "expired") return true;
  const expiresAt = getEffectiveEnrollmentExpiry(enrollment);
  if (!expiresAt) return false;
  const expMs = new Date(expiresAt).getTime();
  if (Number.isNaN(expMs)) return false;
  return expMs <= Date.now();
}

/**
 * Resolves `expires_at` for an enrollment row, hydrating from approved
 * `lms_enrollment_requests` if `expires_at` is not yet stored in DB/JSON
 * (e.g. legacy enrollments or before running migration 26).
 */
export async function resolveEnrollmentWithRequestFallback<
  T extends {
    user_id?: string | null;
    course_id?: string | null;
    enrolled_at?: string | null;
    expires_at?: string | null;
    status?: string | null;
  }
>(admin: any, enrollment: T | null): Promise<T | null> {
  if (!enrollment) return null;

  // If DB column `expires_at` is already populated (either timestamp or explicit null when column exists)
  if (enrollment.expires_at !== undefined && enrollment.expires_at !== null) {
    return enrollment;
  }

  // If DB column doesn't exist (`undefined`), check local JSON store first
  if (enrollment.user_id && enrollment.course_id) {
    const map = readJsonMap<ExpiryMap>(EXPIRIES_FILENAME);
    const key = `${enrollment.user_id}:${enrollment.course_id}`;
    if (Object.prototype.hasOwnProperty.call(map, key)) {
      return { ...enrollment, expires_at: map[key] };
    }
  }

  // Otherwise check latest approved enrollment request for this user + course to derive duration
  if (enrollment.user_id && enrollment.course_id && enrollment.enrolled_at) {
    try {
      const [{ data: reqs }, { data: courseRow }] = await Promise.all([
        admin
          .from("lms_enrollment_requests")
          .select("*")
          .eq("user_id", enrollment.user_id)
          .in("status", ["approved", "active"])
          .order("requested_at", { ascending: false })
          .limit(10),
        admin
          .from("lms_courses")
          .select("title")
          .eq("id", enrollment.course_id)
          .maybeSingle(),
      ]);

      const matchingReq = (reqs ?? []).find(
        (r: any) =>
          r.selected_all ||
          (Array.isArray(r.course_ids) && r.course_ids.includes(enrollment.course_id))
      );

      if (matchingReq) {
        const storedDurs =
          (matchingReq as any).course_durations ||
          getRequestCourseDurationsFallback(matchingReq.id);

        const resolved = resolvePlanFromRequestData({
          courseDurations: storedDurs,
          courseTitleField: matchingReq.course_title,
          courseId: enrollment.course_id,
          courseTitle: courseRow?.title || null,
        });

        if (resolved.durationDays && resolved.durationDays > 0) {
          const computedExpiry = calculateExpiresAt(resolved.durationDays, enrollment.enrolled_at);
          return { ...enrollment, expires_at: computedExpiry };
        }
      }
    } catch {
      // ignore inference error
    }
  }

  return enrollment;
}

/**
 * Batch version for multiple enrollment rows of a single user.
 */
export async function resolveEnrollmentsWithRequestFallback<
  T extends {
    user_id?: string | null;
    course_id?: string | null;
    enrolled_at?: string | null;
    expires_at?: string | null;
    status?: string | null;
  }
>(admin: any, userId: string, enrollments: T[]): Promise<T[]> {
  if (!enrollments || enrollments.length === 0) return [];

  const map = readJsonMap<ExpiryMap>(EXPIRIES_FILENAME);
  const needsLookup = enrollments.some((e) => {
    if (e.expires_at !== undefined && e.expires_at !== null) return false;
    const key = `${userId}:${e.course_id}`;
    return !Object.prototype.hasOwnProperty.call(map, key);
  });

  if (!needsLookup) {
    return enrollments.map((e) => {
      if (e.expires_at !== undefined && e.expires_at !== null) return e;
      const key = `${userId}:${e.course_id}`;
      return Object.prototype.hasOwnProperty.call(map, key)
        ? { ...e, expires_at: map[key] }
        : e;
    });
  }

  try {
    const courseIds = Array.from(new Set(enrollments.map((e) => e.course_id).filter(Boolean))) as string[];
    const [{ data: reqs }, { data: courses }] = await Promise.all([
      admin
        .from("lms_enrollment_requests")
        .select("*")
        .eq("user_id", userId)
        .in("status", ["approved", "active"])
        .order("requested_at", { ascending: false })
        .limit(20),
      courseIds.length > 0
        ? admin.from("lms_courses").select("id, title").in("id", courseIds)
        : Promise.resolve({ data: [] }),
    ]);

    const titleMap = new Map<string, string>(
      (courses ?? []).map((c: any) => [c.id, c.title])
    );

    return enrollments.map((e) => {
      if (e.expires_at !== undefined && e.expires_at !== null) return e;
      const key = `${userId}:${e.course_id}`;
      if (Object.prototype.hasOwnProperty.call(map, key)) {
        return { ...e, expires_at: map[key] };
      }

      if (!e.course_id || !e.enrolled_at) return e;

      const matchingReq = (reqs ?? []).find(
        (r: any) =>
          r.selected_all ||
          (Array.isArray(r.course_ids) && r.course_ids.includes(e.course_id))
      );

      if (matchingReq) {
        const storedDurs =
          (matchingReq as any).course_durations ||
          getRequestCourseDurationsFallback(matchingReq.id);
        const resolved = resolvePlanFromRequestData({
          courseDurations: storedDurs,
          courseTitleField: matchingReq.course_title,
          courseId: e.course_id,
          courseTitle: titleMap.get(e.course_id) || null,
        });

        if (resolved.durationDays && resolved.durationDays > 0) {
          return {
            ...e,
            expires_at: calculateExpiresAt(resolved.durationDays, e.enrolled_at),
          };
        }
      }

      return e;
    });
  } catch {
    return enrollments;
  }
}

export function savePreEnrollmentDurationFallback(email: string, durationDays: number | null) {
  if (!email) return;
  const map = readJsonMap<PreDurationMap>(PRE_DURATIONS_FILENAME);
  const key = email.trim().toLowerCase();
  if (!durationDays || durationDays <= 0) {
    delete map[key];
  } else {
    map[key] = durationDays;
  }
  writeJsonMap(PRE_DURATIONS_FILENAME, map);
}

export function getPreEnrollmentDurationFallback(
  email?: string | null,
  dbDurationDays?: number | null
): number | null {
  if (typeof dbDurationDays === "number" && dbDurationDays > 0) {
    return dbDurationDays;
  }
  if (!email) return null;
  const map = readJsonMap<PreDurationMap>(PRE_DURATIONS_FILENAME);
  const val = map[email.trim().toLowerCase()];
  return typeof val === "number" && val > 0 ? val : null;
}

export function saveRequestCourseDurationsFallback(
  requestId: string,
  courseDurations: Record<string, { planId?: string; planName?: string; durationDays?: number | null }>
) {
  if (!requestId || !courseDurations) return;
  const map = readJsonMap<RequestDurationMap>(REQUEST_DURATIONS_FILENAME);
  map[requestId] = courseDurations;
  writeJsonMap(REQUEST_DURATIONS_FILENAME, map);
}

export function getRequestCourseDurationsFallback(
  requestId?: string | null
): Record<string, { planId?: string; planName?: string; durationDays?: number | null }> | null {
  if (!requestId) return null;
  const map = readJsonMap<RequestDurationMap>(REQUEST_DURATIONS_FILENAME);
  return map[requestId] || null;
}

function isMissingColumnError(errMsg?: string | null, colName?: string): boolean {
  if (!errMsg) return false;
  const lower = errMsg.toLowerCase();
  if (colName && !lower.includes(colName.toLowerCase())) return false;
  return (
    lower.includes("does not exist") ||
    lower.includes("schema cache") ||
    lower.includes("could not find")
  );
}

/**
 * Safely inserts an enrollment request with optional course_durations JSONB,
 * falling back cleanly if the column is not migrated yet.
 */
export async function insertEnrollmentRequestWithDurations(
  admin: any,
  payload: Record<string, any>,
  courseDurations?: Record<string, { planId?: string; planName?: string; durationDays?: number | null }> | null
): Promise<{ id?: string; error?: string }> {
  const fullPayload = courseDurations
    ? { ...payload, course_durations: courseDurations }
    : { ...payload };

  const { data: inserted, error: insErr } = await admin
    .from("lms_enrollment_requests")
    .insert(fullPayload)
    .select("id")
    .single();

  if (!insErr && inserted?.id) {
    return { id: inserted.id };
  }

  if (insErr && isMissingColumnError(insErr.message, "course_durations")) {
    const { data: retryData, error: retryErr } = await admin
      .from("lms_enrollment_requests")
      .insert(payload)
      .select("id")
      .single();

    if (retryErr) {
      return { error: retryErr.message };
    }

    if (retryData?.id && courseDurations) {
      saveRequestCourseDurationsFallback(retryData.id, courseDurations);
    }

    return { id: retryData?.id };
  }

  return { error: insErr?.message || "Failed to submit enrollment request." };
}

/**
 * Safely upserts lms_enrollments rows with expires_at, falling back gracefully
 * if the expires_at column has not been migrated in Supabase yet.
 */
export async function upsertEnrollmentsWithExpiry(
  admin: any,
  params: {
    userId: string;
    courseIds: string[];
    enrolledAt: string;
    expiresAt: string | null;
    amountByCourse?: Map<string, number>;
  }
): Promise<{ error?: string }> {
  const { userId, courseIds, enrolledAt, expiresAt, amountByCourse } = params;
  if (courseIds.length === 0) return {};

  const rowsWithExpiry = courseIds.map((courseId) => ({
    user_id: userId,
    course_id: courseId,
    status: "active",
    amount_paid_inr: amountByCourse ? amountByCourse.get(courseId) ?? 0 : 0,
    enrolled_at: enrolledAt,
    expires_at: expiresAt,
  }));

  const { error: upsertErr } = await admin
    .from("lms_enrollments")
    .upsert(rowsWithExpiry, { onConflict: "user_id,course_id" });

  if (!upsertErr) {
    await admin
      .from("lms_enrollments")
      .update({ status: "active", enrolled_at: enrolledAt, expires_at: expiresAt })
      .eq("user_id", userId)
      .in("course_id", courseIds);

    clearEnrollmentExpiryFallback(userId, courseIds);
    return {};
  }

  if (isMissingColumnError(upsertErr.message, "expires_at")) {
    const rowsWithoutExpiry = courseIds.map((courseId) => ({
      user_id: userId,
      course_id: courseId,
      status: "active",
      amount_paid_inr: amountByCourse ? amountByCourse.get(courseId) ?? 0 : 0,
      enrolled_at: enrolledAt,
    }));

    const { error: retryErr } = await admin
      .from("lms_enrollments")
      .upsert(rowsWithoutExpiry, { onConflict: "user_id,course_id" });

    if (retryErr) {
      return { error: retryErr.message };
    }

    await admin
      .from("lms_enrollments")
      .update({ status: "active", enrolled_at: enrolledAt })
      .eq("user_id", userId)
      .in("course_id", courseIds);

    // Record explicit expiresAt (including null for explicit Lifetime)
    saveEnrollmentExpiryFallback(userId, courseIds, expiresAt);
    return {};
  }

  return { error: upsertErr.message };
}

/**
 * Safely saves a pre-enrollment with optional duration_days, falling back
 * if the duration_days column has not been migrated in Supabase yet.
 */
export async function upsertPreEnrollmentWithDuration(
  admin: any,
  params: {
    email: string;
    courseIds: string[];
    grantedBy: string;
    note: string;
    durationDays: number | null;
  }
): Promise<{ error?: string }> {
  const cleanEmail = params.email.trim().toLowerCase();

  const { data: existingPre } = await admin
    .from("lms_pre_enrollments")
    .select("*")
    .ilike("email", cleanEmail)
    .eq("status", "pending")
    .maybeSingle();

  const mergedIds = existingPre
    ? Array.from(new Set([...(existingPre.course_ids || []), ...params.courseIds]))
    : params.courseIds;

  if (existingPre) {
    const updatePayload: any = {
      course_ids: mergedIds,
      note: params.note || existingPre.note || "Admin manual grant",
      duration_days: params.durationDays,
    };

    const { error: updErr } = await admin
      .from("lms_pre_enrollments")
      .update(updatePayload)
      .eq("id", existingPre.id);

    if (!updErr) {
      savePreEnrollmentDurationFallback(cleanEmail, null);
      return {};
    }

    if (isMissingColumnError(updErr.message, "duration_days")) {
      const { error: retryErr } = await admin
        .from("lms_pre_enrollments")
        .update({
          course_ids: mergedIds,
          note: params.note || existingPre.note || "Admin manual grant",
        })
        .eq("id", existingPre.id);

      if (retryErr) return { error: retryErr.message };
      savePreEnrollmentDurationFallback(cleanEmail, params.durationDays);
      return {};
    }

    return { error: updErr.message };
  }

  const insertPayload: any = {
    email: cleanEmail,
    course_ids: mergedIds,
    granted_by: params.grantedBy,
    note: params.note || "Admin manual grant",
    status: "pending",
    duration_days: params.durationDays,
    created_at: new Date().toISOString(),
  };

  const { error: insErr } = await admin.from("lms_pre_enrollments").insert(insertPayload);

  if (!insErr) {
    savePreEnrollmentDurationFallback(cleanEmail, null);
    return {};
  }

  if (isMissingColumnError(insErr.message, "duration_days")) {
    const { error: retryErr } = await admin.from("lms_pre_enrollments").insert({
      email: cleanEmail,
      course_ids: mergedIds,
      granted_by: params.grantedBy,
      note: params.note || "Admin manual grant",
      status: "pending",
      created_at: new Date().toISOString(),
    });

    if (retryErr) return { error: retryErr.message };
    savePreEnrollmentDurationFallback(cleanEmail, params.durationDays);
    return {};
  }

  return { error: insErr.message };
}

export function savePreEnrollmentMetaFallback(
  email: string,
  meta: { utrNumber?: string; amountInr?: number; note?: string }
) {
  if (!email) return;
  const map = readJsonMap<PreMetaMap>(PRE_META_FILENAME);
  const key = email.trim().toLowerCase();
  map[key] = {
    utrNumber: meta.utrNumber?.trim() || undefined,
    amountInr:
      typeof meta.amountInr === "number" && Number.isFinite(meta.amountInr) && meta.amountInr >= 0
        ? Math.round(meta.amountInr)
        : 0,
    note: meta.note?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  };
  writeJsonMap(PRE_META_FILENAME, map);
}

export function getPreEnrollmentMetaFallback(email?: string | null): PreMetaEntry | null {
  if (!email) return null;
  const map = readJsonMap<PreMetaMap>(PRE_META_FILENAME);
  return map[email.trim().toLowerCase()] ?? null;
}

export function clearPreEnrollmentMetaFallback(email?: string | null) {
  if (!email) return;
  const map = readJsonMap<PreMetaMap>(PRE_META_FILENAME);
  const key = email.trim().toLowerCase();
  if (key in map) {
    delete map[key];
    writeJsonMap(PRE_META_FILENAME, map);
  }
}

/**
 * Logs a manual/admin course grant directly into lms_enrollment_requests as "approved"
 * so it is visible on /admin/payments and /admin/enrollments with the exact UTR/reference text.
 */
export async function logManualGrantToPaymentRecords(
  admin: any,
  params: {
    userId: string;
    courses: { id: string; title: string; durationDays?: number | null }[];
    utrNumber?: string;
    amountInr?: number;
    adminNote?: string | null;
    upiId?: string;
    reviewedBy?: string | null;
    grantedAt?: string;
  }
): Promise<{ error?: string }> {
  if (!params.userId || params.courses.length === 0) return {};

  const nowIso = params.grantedAt || new Date().toISOString();
  const courseIds = params.courses.map((c) => c.id);
  const courseTitle = params.courses.map((c) => c.title).join(", ");
  const cleanAmount =
    typeof params.amountInr === "number" && Number.isFinite(params.amountInr) && params.amountInr >= 0
      ? Math.round(params.amountInr)
      : 0;
  const cleanUtr =
    params.utrNumber?.trim() ||
    params.adminNote?.trim() ||
    "Admin Manual Grant";
  const cleanNote = params.adminNote?.trim() || "Manual access granted by Admin";

  const courseDurations: Record<
    string,
    { planId?: string; planName?: string; durationDays?: number | null }
  > = {};
  for (const c of params.courses) {
    courseDurations[c.id] = {
      planName:
        typeof c.durationDays === "number" && c.durationDays > 0
          ? `${c.durationDays} Days Access`
          : "Full Access",
      durationDays: typeof c.durationDays === "number" && c.durationDays > 0 ? c.durationDays : null,
    };
  }

  const res = await insertEnrollmentRequestWithDurations(
    admin,
    {
      user_id: params.userId,
      course_id: courseIds.length === 1 ? courseIds[0] : null,
      course_title: courseTitle,
      course_ids: courseIds,
      amount_inr: cleanAmount,
      upi_id: params.upiId || "Admin Grant",
      utr_number: cleanUtr,
      payment_proof_url: null,
      selected_all: false,
      status: "approved",
      admin_note: cleanNote,
      requested_at: nowIso,
      reviewed_at: nowIso,
      reviewed_by: params.reviewedBy ?? null,
    },
    courseDurations
  );

  if (res.error) {
    console.warn("[logManualGrantToPaymentRecords] insert warning:", res.error);
    return { error: res.error };
  }
  return {};
}
