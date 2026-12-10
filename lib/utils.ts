import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
}

/**
 * Formats a date string in Indian Standard Time (IST / Asia/Kolkata)
 */
export function formatISTDate(dateStr: string | Date | null | undefined, includeTime = true): string {
  if (!dateStr) return "";
  try {
    const d = typeof dateStr === "string" ? new Date(dateStr) : dateStr;
    if (isNaN(d.getTime())) return String(dateStr);

    const options: Intl.DateTimeFormatOptions = {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      ...(includeTime ? { hour: "numeric", minute: "2-digit", hour12: true } : {}),
    };
    return new Intl.DateTimeFormat("en-IN", options).format(d);
  } catch {
    return String(dateStr);
  }
}

/**
 * Checks whether a given launch date is in the future according to IST time
 */
export function isLaunchDateInFutureIST(launchDateStr: string | null | undefined): boolean {
  if (!launchDateStr) return false;
  try {
    const launchTime = new Date(launchDateStr).getTime();
    return launchTime > Date.now();
  } catch {
    return false;
  }
}

/**
 * Generates an easy-to-read, high-entropy random password for new student accounts.
 * Format: "Charan@" + 6 random unambiguous letters & numbers (e.g. Charan@7xK9p2)
 */
export function generateRandomStudentPassword(): string {
  const chars = "23456789abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  let randomPart = "";
  for (let i = 0; i < 6; i++) {
    randomPart += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `Charan@${randomPart}`;
}
