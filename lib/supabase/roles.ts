const ADMIN_EMAILS = (
  process.env.ADMIN_EMAILS ??
  "yuvakiranreddy7@gmail.com,charanorganics@outlook.com,charanorganics@gmail.com,chinnammadu46@gmail.com"
)
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export function getDefaultLmsRole(email?: string | null) {
  return email && ADMIN_EMAILS.includes(email.toLowerCase()) ? "admin" : "student";
}
