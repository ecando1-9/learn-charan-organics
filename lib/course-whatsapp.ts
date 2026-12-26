/**
 * Helper for storing/reading course WhatsApp group invite links with graceful
 * fallback if the `whatsapp_group_link` column has not yet been migrated in Supabase.
 */

function getNodeModules(): { fs: any; path: any } | null {
  try {
    if (typeof process === "undefined" || !process.versions?.node) {
      return null;
    }
    const req = eval("require") as NodeRequire;
    return { fs: req("fs"), path: req("path") };
  } catch {
    return null;
  }
}

const FALLBACK_FILENAME = "course-whatsapp-links.json";

function getFilePath(): string | null {
  const mods = getNodeModules();
  if (!mods) return null;
  return mods.path.join(process.cwd(), "data", FALLBACK_FILENAME);
}

function readFallbackMap(): Record<string, string> {
  try {
    const mods = getNodeModules();
    const filePath = getFilePath();
    if (mods && filePath && mods.fs.existsSync(filePath)) {
      const raw = mods.fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed as Record<string, string>;
      }
    }
  } catch {
    // ignore read error
  }
  return {};
}

function writeFallbackMap(map: Record<string, string>) {
  try {
    const mods = getNodeModules();
    const filePath = getFilePath();
    if (!mods || !filePath) return;
    const dir = mods.path.dirname(filePath);
    if (!mods.fs.existsSync(dir)) {
      mods.fs.mkdirSync(dir, { recursive: true });
    }
    mods.fs.writeFileSync(filePath, JSON.stringify(map, null, 2), "utf8");
  } catch {
    // ignore write error on read-only filesystems
  }
}

export function sanitizeWhatsappGroupLink(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") {
      return null;
    }
    const host = url.hostname.toLowerCase();
    const isWhatsappHost =
      host === "chat.whatsapp.com" ||
      host === "wa.me" ||
      host === "whatsapp.com" ||
      host.endsWith(".whatsapp.com");
    if (!isWhatsappHost) {
      return null;
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function isValidWhatsappGroupLinkInput(raw?: string | null): boolean {
  if (!raw || !raw.trim()) return true;
  const trimmed = raw.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:") return false;
    const host = url.hostname.toLowerCase();
    return (
      host === "chat.whatsapp.com" ||
      host === "wa.me" ||
      host === "whatsapp.com" ||
      host.endsWith(".whatsapp.com")
    );
  } catch {
    return false;
  }
}

export function getCourseWhatsappLinkFallback(
  courseId?: string | null,
  dbValue?: string | null
): string | null {
  const cleanDb = sanitizeWhatsappGroupLink(dbValue);
  if (cleanDb) return cleanDb;
  if (!courseId) return null;
  const map = readFallbackMap();
  return sanitizeWhatsappGroupLink(map[courseId]);
}

export function saveCourseWhatsappLinkFallback(
  courseId: string,
  link?: string | null
) {
  if (!courseId) return;
  const map = readFallbackMap();
  const clean = sanitizeWhatsappGroupLink(link);
  if (clean) {
    map[courseId] = clean;
  } else {
    delete map[courseId];
  }
  writeFallbackMap(map);
}

export function getAllWhatsappLinkFallbacks(): Record<string, string> {
  return readFallbackMap();
}
