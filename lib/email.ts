import { Resend } from "resend";
import { PAYMENT_CONFIG } from "@/lib/payment-config";

export interface CourseUnlockedItem {
  id: string;
  title: string;
  price?: number;
  slug?: string;
  thumbnail_url?: string | null;
  duration?: string;
  planName?: string;
  expiresAt?: string | null;
  whatsappGroupLink?: string | null;
  isUpcoming?: boolean;
  launchDate?: string | null;
}

export interface EnrollmentApprovalEmailParams {
  studentEmail: string;
  studentName: string;
  studentPhone?: string | null;
  courses: CourseUnlockedItem[];
  totalAmount: number;
  utrNumber?: string | null;
  requestId?: string;
  paymentId?: string | null;
  appUrl?: string;
  requestedCourseTitles?: string | null;
  paymentGatewayLabel?: string;
}

/**
 * Formats the sender address in industry-standard format:
 * "Charan Organics Academy <learn@charanorganics.com>"
 * Supports EMAIL_FROM, RESEND_FROM_EMAIL, and EMAIL_FORM (common typo).
 */
export function getEmailFromAddress(): string {
  const configured =
    process.env.EMAIL_FROM ||
    process.env.RESEND_FROM_EMAIL ||
    process.env.EMAIL_FORM ||
    "learn@charanorganics.com";

  const trimmed = configured.trim();

  // If already includes a display name, e.g. "Name <email@domain.com>"
  if (trimmed.includes("<") && trimmed.includes(">")) {
    return trimmed;
  }

  // If plain email, wrap with the official Academy display name
  return `Charan Organics Academy <${trimmed}>`;
}

export async function sendEnrollmentApprovalEmail({
  studentEmail,
  studentName,
  studentPhone,
  courses,
  totalAmount,
  utrNumber,
  requestId,
  paymentId,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://learn.charanorganics.com"),
  requestedCourseTitles,
  paymentGatewayLabel,
}: EnrollmentApprovalEmailParams) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.warn("[Resend] RESEND_API_KEY is not configured in environment variables. Email notification skipped.");
    return {
      success: false,
      error: "RESEND_API_KEY not configured. Please add RESEND_API_KEY to your .env.local file.",
    };
  }

  try {
    const resend = new Resend(apiKey);
    const fromSender = getEmailFromAddress();

    // Use the FULL Cashfree order ID (e.g. COA_MY4GYCSC_2FEB624E) so every receipt reference is 100% unique!
    const cleanReqId = requestId?.trim() || "";
    const invoiceRef = cleanReqId
      ? cleanReqId.toUpperCase().startsWith("COA_")
        ? cleanReqId.toUpperCase()
        : `COA-ENR-${cleanReqId.slice(0, 12).toUpperCase()}`
      : `COA-ENR-${Date.now().toString(36).toUpperCase()}`;

    const isCashfreeGateway = Boolean(
      paymentGatewayLabel && paymentGatewayLabel.toLowerCase().includes("cashfree")
    );

    const issueDate = new Date().toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const issueTime = new Date().toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
    });

    const studentConsoleLink = `${appUrl}/dashboard`;
    const coursesDashboardLink = `${appUrl}/dashboard/courses`;
    const certificatesDashboardLink = `${appUrl}/dashboard/certificates`;
    const communityLink = `${appUrl}/community`;

    const whatsappCourses = courses.filter((c) => Boolean(c.whatsappGroupLink));
    const whatsappBannerHtml =
      whatsappCourses.length > 0
        ? `
              <!-- Official Batch WhatsApp Group Invite Card -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f0fdf8; border: 1px solid #86d4b8; border-left: 4px solid #008069; border-radius: 12px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <div style="color: #008069; font-weight: 700; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px;">
                      Official Batch Community
                    </div>
                    <div style="color: #0b291b; font-size: 15px; font-weight: 800; margin-bottom: 4px;">
                      Join Your Course WhatsApp Group
                    </div>
                    <p style="color: #4b5563; font-size: 12px; line-height: 1.55; margin: 0 0 12px 0;">
                      Get batch announcements, live session reminders, launch alerts, and faculty support directly on WhatsApp.
                    </p>
                    ${whatsappCourses
                      .map(
                        (c) => `
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px solid #d1e9df; border-radius: 10px; margin-bottom: 8px;">
                        <tr>
                          <td class="stack-col" style="padding: 12px 14px; vertical-align: middle;">
                            <div style="font-size: 13px; font-weight: 700; color: #0b291b; line-height: 1.3;">${escapeHtml(c.title)}</div>
                            ${c.planName ? `<div style="font-size: 11px; color: #008069; font-weight: 600; margin-top: 2px;">${escapeHtml(c.planName)}</div>` : ""}
                            <div style="font-size: 11px; color: #6b7280; margin-top: 4px; word-break: break-all;">
                              <a href="${escapeHtml(c.whatsappGroupLink!)}" target="_blank" rel="noopener noreferrer" style="color: #008069; text-decoration: underline;">${escapeHtml(c.whatsappGroupLink!)}</a>
                            </div>
                          </td>
                          <td class="stack-col stack-btn" width="190" align="right" style="padding: 12px 14px; vertical-align: middle;">
                            <a href="${escapeHtml(c.whatsappGroupLink!)}" target="_blank" rel="noopener noreferrer" style="background-color: #008069; color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 600; line-height: 1; padding: 11px 18px; border-radius: 8px; display: inline-block; white-space: nowrap;">
                              Join WhatsApp Group &rarr;
                            </a>
                          </td>
                        </tr>
                      </table>`
                      )
                      .join("")}
                  </td>
                </tr>
              </table>
        `
        : "";

    // Corporate Course Cards HTML — aligned metadata grid + clean button footer
    const coursesListHtml = courses
      .map((c, index) => {
        const directCourseUrl = `${appUrl}/learn/${c.slug || c.id}/main-video`;
        const overviewCourseUrl = `${appUrl}/courses/${c.slug || c.id}`;
        const thumbnailSrc =
          c.thumbnail_url ||
          "https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png";
        const launchFormatted = c.launchDate
          ? new Date(c.launchDate).toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : null;
        const expiryFormatted = c.expiresAt
          ? new Date(c.expiresAt).toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
              day: "numeric",
              month: "short",
              year: "numeric",
            })
          : null;

        return `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px solid #d7e5dc; border-radius: 14px; margin-bottom: 16px; overflow: hidden;">
          <tr>
            <td style="padding: 18px 20px 14px 20px;">
              <!-- Card Header: Thumbnail + Title + Price -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td width="68" style="vertical-align: top; padding-right: 14px;">
                    <img src="${escapeHtml(thumbnailSrc)}" alt="${escapeHtml(c.title)}" width="68" height="68" style="width: 68px; height: 68px; object-fit: cover; border-radius: 10px; display: block; border: 1px solid #dce8dd;" />
                  </td>
                  <td style="vertical-align: top;">
                    <div style="margin-bottom: 4px;">
                      <span style="display: inline-block; background-color: #ecfdf5; color: #065f46; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; padding: 2px 8px; border-radius: 4px; border: 1px solid #a7f3d0;">
                        Course ${index + 1} &bull; Active License
                      </span>
                    </div>
                    <h3 style="margin: 0; color: #0b291b; font-size: 16px; font-weight: 800; line-height: 1.3;">
                      ${escapeHtml(c.title)}
                    </h3>
                    <p style="margin: 5px 0 0 0; font-size: 12px; color: #6b7280; line-height: 1.4;">
                      HD Video Masterclass &bull; Printable PDF Guides &bull; Completion Certificate
                    </p>
                  </td>
                  <td width="82" align="right" style="vertical-align: top; padding-left: 10px;">
                    <div style="background-color: #f3f8f5; border: 1px solid #dce8dd; border-radius: 8px; padding: 6px 10px; text-align: right; display: inline-block;">
                      <div style="font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; font-weight: 700;">Paid</div>
                      <div style="font-size: 15px; font-weight: 800; color: #0b291b; white-space: nowrap;">
                        ${c.price !== undefined && c.price !== null ? `&#8377;${Number(c.price).toLocaleString("en-IN")}` : "Active"}
                      </div>
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Metadata Bar -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top: 14px; background-color: #f8faf8; border: 1px solid #e6eee9; border-radius: 8px;">
                <tr>
                  <td width="50%" style="padding: 9px 12px; border-right: 1px solid #e6eee9; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; font-weight: 700;">Access Plan</div>
                    <div style="font-size: 12px; font-weight: 700; color: #0b291b; margin-top: 2px;">${escapeHtml(c.planName || "Standard Access")}</div>
                  </td>
                  <td width="50%" style="padding: 9px 12px; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; font-weight: 700;">
                      ${c.isUpcoming && launchFormatted ? "Official Launch" : "Valid Until"}
                    </div>
                    <div style="font-size: 12px; font-weight: 700; color: ${c.isUpcoming && launchFormatted ? "#b45309" : "#065f46"}; margin-top: 2px;">
                      ${c.isUpcoming && launchFormatted ? `${escapeHtml(launchFormatted)} IST` : expiryFormatted ? escapeHtml(expiryFormatted) : "Active"}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Card Action Button Footer -->
          <tr>
            <td style="background-color: #fbfdfb; border-top: 1px solid #e8f0eb; padding: 12px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td class="stack-col" style="vertical-align: middle;">
                    <table role="presentation" cellspacing="0" cellpadding="0" style="display: inline-table;">
                      <tr>
                        <td style="padding-right: 8px; padding-bottom: 4px;">
                          <a href="${directCourseUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #12382a; color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 600; line-height: 1; padding: 10px 16px; border-radius: 8px; display: inline-block; white-space: nowrap;">
                            ${c.isUpcoming ? "View Course Details &rarr;" : "&#9654; Launch Course &rarr;"}
                          </a>
                        </td>
                        ${c.whatsappGroupLink ? `<td style="padding-right: 8px; padding-bottom: 4px;"><a href="${escapeHtml(c.whatsappGroupLink)}" target="_blank" rel="noopener noreferrer" style="background-color: #008069; color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 600; line-height: 1; padding: 10px 16px; border-radius: 8px; display: inline-block; white-space: nowrap;">Join WhatsApp &rarr;</a></td>` : ""}
                      </tr>
                    </table>
                  </td>
                  <td class="stack-col" align="right" style="vertical-align: middle; white-space: nowrap;">
                    <a href="${overviewCourseUrl}" target="_blank" rel="noopener noreferrer" style="font-size: 12px; color: #166534; font-weight: 600; text-decoration: underline;">
                      Curriculum &amp; Notes &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      `;
      })
      .join("");

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Official Admission &amp; Course License - Charan Organics Academy</title>
  <style>
    @media only screen and (max-width: 600px) {
      .email-container { width: 100% !important; border-radius: 14px !important; }
      .email-pad { padding-left: 18px !important; padding-right: 18px !important; }
      .stack-col { display: block !important; width: 100% !important; text-align: left !important; padding-left: 0 !important; padding-right: 0 !important; }
      .stack-btn { padding-top: 0 !important; }
      .grid-half { display: block !important; width: 100% !important; border-right: none !important; }
      .quick-tile { display: inline-block !important; width: 48% !important; margin-bottom: 8px !important; box-sizing: border-box !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #eef2ef; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937; -webkit-font-smoothing: antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #eef2ef; padding: 28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" class="email-container" style="width: 100%; max-width: 640px; background-color: #ffffff; border-radius: 18px; overflow: hidden; box-shadow: 0 10px 30px rgba(11, 41, 27, 0.08); border: 1px solid #d7e5dc;">

          <!-- Corporate Header Banner -->
          <tr>
            <td style="background-color: #0b291b; padding: 32px 28px 26px 28px; text-align: center; border-bottom: 3px solid #10b981;">
              <img src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png" alt="Charan Organics Academy" width="64" height="64" style="display: block; margin: 0 auto 12px auto; border-radius: 14px; border: 2px solid rgba(255,255,255,0.22); background-color: #ffffff;" />
              <h1 style="color: #ffffff; margin: 0; font-size: 23px; font-weight: 800; letter-spacing: -0.3px;">Charan Organics Academy</h1>
              <p style="color: #a7f3d0; margin: 5px 0 0 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.6px;">Official Admission Confirmation &amp; Course License</p>
            </td>
          </tr>

          <!-- Document Sub-Header Bar -->
          <tr>
            <td class="email-pad" style="background-color: #071f14; padding: 10px 28px; font-size: 11px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td class="stack-col" style="color: #9cd6ba; font-weight: 600;">
                    Order Ref: <span style="color: #ffffff; font-family: 'Courier New', monospace; font-weight: 700;">${escapeHtml(invoiceRef)}</span>
                  </td>
                  <td class="stack-col" align="right" style="color: #9cd6ba; font-weight: 600;">
                    Issued: <span style="color: #ffffff; font-weight: 700;">${issueDate}, ${issueTime} IST</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td class="email-pad" style="padding: 28px 28px 20px 28px;">

              <!-- Verification Confirmation Strip -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-left: 4px solid #059669; border-radius: 10px; margin-bottom: 24px;">
                <tr>
                  <td width="44" align="center" style="padding: 14px 0 14px 14px; vertical-align: middle;">
                    <div style="width: 28px; height: 28px; line-height: 28px; border-radius: 50%; background-color: #059669; color: #ffffff; font-size: 15px; font-weight: 800; text-align: center;">&#10003;</div>
                  </td>
                  <td style="padding: 14px 16px 14px 10px; vertical-align: middle;">
                    <div style="color: #065f46; font-weight: 800; font-size: 14px;">Payment Verified &amp; Course Access Unlocked</div>
                    <div style="color: #047857; font-size: 12px; margin-top: 2px; line-height: 1.5;">
                      ${isCashfreeGateway ? "Instantly verified by Cashfree Payment Gateway." : "Verified by the admissions desk."} Your videos, formulation PDFs, and certificate tracking are now active.
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Student Greeting -->
              <h2 style="color: #0b291b; margin: 0 0 8px 0; font-size: 20px; font-weight: 800;">
                Dear ${escapeHtml(studentName || "Learner")},
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 22px 0;">
                Welcome to <strong>Charan Organics Academy</strong>! Your enrollment has been officially confirmed. Below is your payment receipt, course license details, and direct access links to get started.
              </p>

              ${whatsappBannerHtml}

              <!-- Structured Official Payment Receipt Grid -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px solid #d7e5dc; border-radius: 14px; margin-bottom: 24px; overflow: hidden;">
                <tr>
                  <td colspan="2" style="padding: 12px 18px; background-color: #f0f6f2; border-bottom: 1px solid #d7e5dc;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.9px; color: #065f46;">
                          Official Admission &amp; Payment Receipt
                        </td>
                        <td align="right" style="font-size: 11px; font-family: 'Courier New', monospace; color: #374151; font-weight: 700;">
                          ${escapeHtml(invoiceRef)}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td class="grid-half" width="50%" style="padding: 12px 18px; border-right: 1px solid #ebf1ed; border-bottom: 1px solid #ebf1ed; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; font-weight: 700;">Student Name</div>
                    <div style="font-size: 13px; font-weight: 700; color: #0b291b; margin-top: 2px;">${escapeHtml(studentName || "Student")}</div>
                  </td>
                  <td class="grid-half" width="50%" style="padding: 12px 18px; border-bottom: 1px solid #ebf1ed; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; font-weight: 700;">Payment Status</div>
                    <div style="font-size: 13px; font-weight: 700; color: #059669; margin-top: 2px;">&#10003; Verified &amp; Paid</div>
                  </td>
                </tr>
                <tr>
                  <td class="grid-half" width="50%" style="padding: 12px 18px; border-right: 1px solid #ebf1ed; border-bottom: 1px solid #ebf1ed; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; font-weight: 700;">Registered Email</div>
                    <div style="font-size: 12px; font-weight: 600; color: #1f2937; margin-top: 2px; word-break: break-all;">${escapeHtml(studentEmail)}</div>
                  </td>
                  <td class="grid-half" width="50%" style="padding: 12px 18px; border-bottom: 1px solid #ebf1ed; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; font-weight: 700;">Payment Method</div>
                    <div style="font-size: 12px; font-weight: 600; color: #1f2937; margin-top: 2px;">${escapeHtml(paymentGatewayLabel || "Online Payment")}</div>
                  </td>
                </tr>
                ${studentPhone || utrNumber || paymentId ? `
                <tr>
                  <td class="grid-half" width="50%" style="padding: 12px 18px; border-right: 1px solid #ebf1ed; border-bottom: 1px solid #ebf1ed; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; font-weight: 700;">${studentPhone ? "Mobile / WhatsApp" : "Account Type"}</div>
                    <div style="font-size: 12px; font-weight: 600; color: #1f2937; margin-top: 2px;">${studentPhone ? escapeHtml(studentPhone) : "Student Portal Account"}</div>
                  </td>
                  <td class="grid-half" width="50%" style="padding: 12px 18px; border-bottom: 1px solid #ebf1ed; vertical-align: top;">
                    <div style="font-size: 10px; text-transform: uppercase; letter-spacing: 0.6px; color: #6b7280; font-weight: 700;">Transaction Reference</div>
                    <div style="font-size: 11px; font-family: 'Courier New', monospace; font-weight: 700; color: #1f2937; margin-top: 2px;">
                      ${utrNumber ? `UTR: ${escapeHtml(utrNumber)}` : ""}${utrNumber && paymentId ? "<br>" : ""}${paymentId ? `ID: ${escapeHtml(paymentId)}` : !utrNumber ? "Verified" : ""}
                    </div>
                  </td>
                </tr>` : ""}
                <tr style="background-color: #f4f9f6;">
                  <td style="padding: 14px 18px; font-size: 13px; font-weight: 700; color: #0b291b;">
                    Total Verified Tuition / Fee Paid
                  </td>
                  <td align="right" style="padding: 14px 18px; font-size: 20px; font-weight: 800; color: #0b291b;">
                    &#8377;${totalAmount.toLocaleString("en-IN")}
                  </td>
                </tr>
              </table>

              <!-- Unlocked Courses Section -->
              <div style="margin-bottom: 26px;">
                <div style="margin-bottom: 12px;">
                  <h3 style="margin: 0; color: #0b291b; font-size: 14px; text-transform: uppercase; letter-spacing: 0.8px; font-weight: 800;">
                    Your Unlocked Masterclasses (${courses.length})
                  </h3>
                  <p style="margin: 3px 0 0 0; font-size: 12px; color: #6b7280;">Access your lessons, PDF recipe manuals, and batch community links below.</p>
                </div>
                ${coursesListHtml}
              </div>

              <!-- Student Learning Console Quick Navigation Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8faf8; border: 1px solid #d7e5dc; border-radius: 14px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 22px 20px; text-align: center;">
                    <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: #166534;">
                      Student Learning Console
                    </div>
                    <h3 style="margin: 4px 0 14px 0; color: #0b291b; font-size: 16px; font-weight: 800;">
                      Manage Your Courses, Notes &amp; Certificates
                    </h3>
                    <a href="${studentConsoleLink}" target="_blank" rel="noopener noreferrer" style="background-color: #166534; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 600; line-height: 1; padding: 13px 28px; border-radius: 8px; display: inline-block; margin-bottom: 18px;">
                      Open Student Console &rarr;
                    </a>

                    <table role="presentation" width="100%" cellspacing="6" cellpadding="0">
                      <tr>
                        <td class="quick-tile" align="center" width="25%" style="background-color: #ffffff; border: 1px solid #dce8dd; border-radius: 10px; padding: 11px 6px;">
                          <a href="${coursesDashboardLink}" target="_blank" rel="noopener noreferrer" style="text-decoration: none; display: block;">
                            <div style="font-size: 11px; font-weight: 700; color: #0b291b;">My Courses</div>
                            <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">Videos</div>
                          </a>
                        </td>
                        <td class="quick-tile" align="center" width="25%" style="background-color: #ffffff; border: 1px solid #dce8dd; border-radius: 10px; padding: 11px 6px;">
                          <a href="${coursesDashboardLink}" target="_blank" rel="noopener noreferrer" style="text-decoration: none; display: block;">
                            <div style="font-size: 11px; font-weight: 700; color: #0b291b;">Recipe Notes</div>
                            <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">PDF Guides</div>
                          </a>
                        </td>
                        <td class="quick-tile" align="center" width="25%" style="background-color: #ffffff; border: 1px solid #dce8dd; border-radius: 10px; padding: 11px 6px;">
                          <a href="${certificatesDashboardLink}" target="_blank" rel="noopener noreferrer" style="text-decoration: none; display: block;">
                            <div style="font-size: 11px; font-weight: 700; color: #0b291b;">Certificates</div>
                            <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">Download</div>
                          </a>
                        </td>
                        <td class="quick-tile" align="center" width="25%" style="background-color: #ffffff; border: 1px solid #dce8dd; border-radius: 10px; padding: 11px 6px;">
                          <a href="${communityLink}" target="_blank" rel="noopener noreferrer" style="text-decoration: none; display: block;">
                            <div style="font-size: 11px; font-weight: 700; color: #0b291b;">Batch Chat</div>
                            <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">Q&amp;A Help</div>
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- 3-Step Corporate Onboarding Guide -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px solid #e2ebd8; border-radius: 14px; margin-bottom: 22px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <div style="margin: 0 0 14px 0; color: #0b291b; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.7px;">
                      3 Steps to Begin Your Formulation Training
                    </div>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="34" style="vertical-align: top; padding-bottom: 12px;">
                          <div style="width: 24px; height: 24px; line-height: 24px; border-radius: 50%; background-color: #e6f4ec; color: #166534; font-size: 12px; font-weight: 800; text-align: center;">1</div>
                        </td>
                        <td style="padding-bottom: 12px; font-size: 13px; color: #374151; line-height: 1.55;">
                          <strong>Sign In to Your Account:</strong> Open <a href="${appUrl}/login" style="color: #166534; font-weight: 700; text-decoration: underline;">learn.charanorganics.com</a> using <strong>${escapeHtml(studentEmail)}</strong>.
                        </td>
                      </tr>
                      <tr>
                        <td width="34" style="vertical-align: top; padding-bottom: 12px;">
                          <div style="width: 24px; height: 24px; line-height: 24px; border-radius: 50%; background-color: #e6f4ec; color: #166534; font-size: 12px; font-weight: 800; text-align: center;">2</div>
                        </td>
                        <td style="padding-bottom: 12px; font-size: 13px; color: #374151; line-height: 1.55;">
                          <strong>Watch Lessons &amp; View PDFs:</strong> Stream HD training videos anytime on phone, tablet, or laptop and view protected formulation sheets.
                        </td>
                      </tr>
                      <tr>
                        <td width="34" style="vertical-align: top;">
                          <div style="width: 24px; height: 24px; line-height: 24px; border-radius: 50%; background-color: #e6f4ec; color: #166534; font-size: 12px; font-weight: 800; text-align: center;">3</div>
                        </td>
                        <td style="font-size: 13px; color: #374151; line-height: 1.55;">
                          <strong>Ask Questions &amp; Earn Certificate:</strong> Post questions directly beneath your lesson or in <a href="${communityLink}" style="color: #166534; font-weight: 700; text-decoration: underline;">Community</a>, and download your certificate under <a href="${certificatesDashboardLink}" style="color: #166534; font-weight: 700; text-decoration: underline;">Certificates</a>.
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Student Helpline & Support Desk -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f7faf8; border-radius: 12px; border: 1px solid #dce8dd;">
                <tr>
                  <td style="padding: 16px 18px; font-size: 12px; color: #4b5563; line-height: 1.8; text-align: center;">
                    <div style="color: #0b291b; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 4px;">
                      Academy Student Support &amp; Faculty Desk
                    </div>
                    WhatsApp: <a href="https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}" style="color: #008069; font-weight: 700; text-decoration: none;">+91 ${PAYMENT_CONFIG.supportPhone}</a>
                    &nbsp;&middot;&nbsp;
                    Phone: <a href="tel:${PAYMENT_CONFIG.supportPhone}" style="color: #166534; font-weight: 700; text-decoration: none;">+91 ${PAYMENT_CONFIG.supportPhone}</a>
                    &nbsp;&middot;&nbsp;
                    Alt: <a href="tel:${PAYMENT_CONFIG.upiPhoneNumber}" style="color: #166534; font-weight: 700; text-decoration: none;">+91 ${PAYMENT_CONFIG.upiPhoneNumber}</a><br>
                    Email: <a href="mailto:orders@charanorganics.com" style="color: #166534; font-weight: 700; text-decoration: none;">orders@charanorganics.com</a>
                    &nbsp;&middot;&nbsp;
                    Mon &ndash; Sat, 9:00 AM &ndash; 7:00 PM IST
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Corporate Legal Footer -->
          <tr>
            <td style="background-color: #edf3ec; padding: 28px 32px; border-top: 1px solid #dce8dd; text-align: center;">
              <p style="color: #0b291b; font-size: 13px; font-weight: 800; margin: 0 0 4px 0;">
                Charan Organics Academy
              </p>
              <p style="color: #6b7280; font-size: 11px; line-height: 1.5; margin: 0 0 10px 0;">
                India's Premier Academy for Organic Cosmetic Chemistry, Botanical Extractions, and Soapmaking<br>
                Registered Trademark under The Trademarks Act, 1999 &bull; Commercial License &amp; Formulation Training
              </p>
              <p style="color: #9ca3af; font-size: 10px; margin: 0;">
                This official transmission and course license receipt is issued to ${escapeHtml(studentEmail)}.<br>
                &copy; ${new Date().getFullYear()} Charan Organics Academy. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const data = await resend.emails.send({
      from: fromSender,
      to: [studentEmail],
      subject: `🎓 Enrollment Confirmed: Your Course Access is Active | Charan Organics Academy`,
      html: htmlContent,
    });

    return { success: true, data };
  } catch (error: any) {
    console.error("[Resend] Error sending approval email:", error);
    return { success: false, error: error?.message || "Failed to send email" };
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export interface PasswordResetEmailParams {
  toEmail: string;
  userName?: string;
  resetLink: string;
  otpCode?: string;
  appUrl?: string;
}

export async function sendPasswordResetEmail({
  toEmail,
  userName,
  resetLink,
  otpCode,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://learn.charanorganics.com"),
}: PasswordResetEmailParams) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.warn("[Resend] RESEND_API_KEY is not configured in environment variables. Password reset email skipped.");
    return {
      success: false,
      error: "RESEND_API_KEY not configured. Please add RESEND_API_KEY to your .env.local file.",
    };
  }

  try {
    const resend = new Resend(apiKey);
    const fromSender = getEmailFromAddress();

    const issueDate = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset Your Password - Charan Organics Academy</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f8f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f5f8f5; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background-color: #ffffff; border-radius: 26px; overflow: hidden; box-shadow: 0 6px 24px rgba(0,0,0,0.07); border: 1px solid #e2ebe0;">
          
          <!-- Corporate Header Banner -->
          <tr>
            <td style="background-color: #0b291b; padding: 34px 28px 28px 28px; text-align: center; border-bottom: 3px solid #10b981;">
              <img src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png" alt="Charan Organics Logo" width="70" height="70" style="display: block; margin: 0 auto 12px auto; border-radius: 16px; border: 2px solid rgba(255,255,255,0.25); background-color: #ffffff;" />
              <h1 style="color: #ffffff; margin: 0; font-size: 23px; font-weight: 900; letter-spacing: -0.5px;">Charan Organics Academy</h1>
              <p style="color: #a7f3d0; margin: 6px 0 0 0; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.4px;">Account Security &bull; Password Reset</p>
            </td>
          </tr>

          <!-- Document Sub-Header Bar -->
          <tr>
            <td style="background-color: #071f14; padding: 10px 28px; color: #d1fae5; font-size: 11px; font-weight: 600;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="color: #9cd6ba;">Request For: <span style="color: #ffffff; font-weight: 700;">${escapeHtml(toEmail)}</span></td>
                  <td style="text-align: right; color: #9cd6ba;">Date: <span style="color: #ffffff; font-weight: 700;">${issueDate}</span></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 32px 28px 22px 28px;">
              <h2 style="color: #0b291b; margin: 0 0 10px 0; font-size: 20px; font-weight: 800;">
                Hello ${escapeHtml(userName || "Learner")},
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 18px 0;">
                We received a request to reset the password for your <strong>Charan Organics Academy</strong> account.
              </p>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 24px 0;">
                Click the button below to choose a new password. For security reasons, this link is valid for <strong>1 hour</strong> and can only be used once.
              </p>

              <!-- Reset Password Button -->
              <div style="text-align: center; margin: 26px 0 28px 0;">
                <a href="${resetLink}" target="_blank" rel="noopener noreferrer" style="background-color: #166534; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; padding: 14px 34px; border-radius: 50px; display: inline-block; box-shadow: 0 4px 14px rgba(22, 101, 52, 0.35); letter-spacing: 0.3px;">
                  Reset My Password &rarr;
                </a>
              </div>

              ${otpCode ? `
              <!-- 6-digit OTP code alternative -->
              <div style="background-color: #f7faf7; border: 1px solid #dce8dd; border-radius: 16px; padding: 18px 20px; text-align: center; margin-bottom: 24px;">
                <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 800; color: #166534; text-transform: uppercase; letter-spacing: 0.8px;">
                  Or use this 6-digit security code
                </p>
                <div style="font-family: monospace, Courier, sans-serif; font-size: 28px; font-weight: 900; letter-spacing: 6px; color: #0b291b; padding: 6px 0;">
                  ${escapeHtml(otpCode)}
                </div>
                <p style="margin: 4px 0 0 0; font-size: 11px; color: #6b7280;">
                  You can enter this code directly on the reset password screen.
                </p>
              </div>
              ` : ""}

              <!-- Security Info Box -->
              <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 16px; padding: 16px 20px; margin-bottom: 24px;">
                <div style="color: #065f46; font-weight: 800; font-size: 13px; margin-bottom: 4px;">
                  🛡️ Security Tip
                </div>
                <div style="color: #047857; font-size: 12px; line-height: 1.55;">
                  If you did not request a password reset, you can safely disregard this email. Your current password remains secure and will not be changed.
                </div>
              </div>

              <!-- Fallback Link -->
              <div style="border-top: 1px dashed #cbdad0; padding-top: 16px; margin-top: 20px;">
                <div style="font-size: 11px; color: #6b7280; margin-bottom: 6px; font-weight: 600;">
                  Button not working? Copy and paste this URL directly into your web browser:
                </div>
                <div style="font-size: 11px; color: #166534; word-break: break-all; background-color: #f7faf7; padding: 10px 14px; border-radius: 10px; font-family: monospace; border: 1px solid #dce8dd; line-height: 1.4;">
                  ${escapeHtml(resetLink)}
                </div>
              </div>

              <!-- Support Desk -->
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color: #f7faf5; border-radius: 14px; border: 1px solid #dce8dd; padding: 14px; margin-top: 24px;">
                <tr>
                  <td style="font-size: 11px; color: #4b5563; line-height: 1.6; text-align: center;">
                    Need help? WhatsApp: <a href="https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}" style="color: #166534; font-weight: 800; text-decoration: none;">+91 ${PAYMENT_CONFIG.supportPhone}</a> &nbsp;|&nbsp;
                    Email: <a href="mailto:orders@charanorganics.com" style="color: #166534; font-weight: 700; text-decoration: none;">orders@charanorganics.com</a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Corporate Legal Footer -->
          <tr>
            <td style="background-color: #edf3ec; padding: 22px 28px; border-top: 1px solid #dce8dd; text-align: center;">
              <p style="color: #0b291b; font-size: 12px; font-weight: 800; margin: 0 0 4px 0;">
                Charan Organics Academy
              </p>
              <p style="color: #6b7280; font-size: 10px; line-height: 1.4; margin: 0 0 6px 0;">
                India's Premier Academy for Organic Cosmetic Chemistry, Botanical Extractions, and Soapmaking
              </p>
              <p style="color: #9ca3af; font-size: 10px; margin: 0;">
                &copy; ${new Date().getFullYear()} Charan Organics Academy. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const data = await resend.emails.send({
      from: fromSender,
      to: [toEmail],
      subject: `🔑 Reset Your Password | Charan Organics Academy`,
      html: htmlContent,
    });

    return { success: true, data };
  } catch (error: any) {
    console.error("[Resend] Error sending password reset email:", error);
    return { success: false, error: error?.message || "Failed to send reset email" };
  }
}

export async function sendTestEmail(toEmail: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { success: false, error: "RESEND_API_KEY not configured in environment." };
  }
  try {
    const resend = new Resend(apiKey);
    const fromSender = getEmailFromAddress();
    const data = await resend.emails.send({
      from: fromSender,
      to: [toEmail],
      subject: "🧪 Test Delivery: Charan Organics Academy Resend Verification",
      html: `
        <div style="font-family: -apple-system, sans-serif; padding: 25px; color: #12382a; background-color: #f7f9f6; border-radius: 12px; max-width: 500px; margin: 0 auto; border: 1px solid #e2ebd8;">
          <h2 style="margin-top: 0; color: #12382a;">Charan Organics Academy</h2>
          <p style="font-size: 15px; color: #2d3748;">
            Hello! This confirms that your Resend email setup is <b>100% active and working</b> from both <b>localhost</b> and production.
          </p>
          <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 8px; padding: 12px; margin: 15px 0;">
            <p style="margin: 0; font-size: 13px; color: #065f46; font-weight: bold;">
              Sender: ${escapeHtml(fromSender)}
            </p>
          </div>
          <p style="font-size: 13px; color: #718096; margin-bottom: 0;">
            Sent successfully at ${new Date().toLocaleString("en-IN")}.
          </p>
        </div>
      `,
    });
    return { success: true, data };
  } catch (err: any) {
    console.error("[sendTestEmail] Error:", err);
    return { success: false, error: err?.message || "Failed to send test email" };
  }
}


export interface StudentWelcomeCredentialsEmailParams {
  studentEmail: string;
  studentName?: string;
  password: string;
  courses?: { id: string; title: string; slug?: string }[];
  appUrl?: string;
  adminNote?: string;
}

/**
 * Sends newly created student login credentials (email + password + direct login link)
 * and lists any unlocked course workshops.
 */
export async function sendStudentWelcomeCredentialsEmail({
  studentEmail,
  studentName,
  password,
  courses = [],
  appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://learn.charanorganics.com"),
  adminNote,
}: StudentWelcomeCredentialsEmailParams) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.warn("[Resend] RESEND_API_KEY is not configured in environment variables. Credentials email skipped.");
    return {
      success: false,
      error: "RESEND_API_KEY not configured. Credentials saved in admin panel.",
    };
  }

  try {
    const resend = new Resend(apiKey);
    const fromSender = getEmailFromAddress();

    const issueDate = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const loginUrl = `${appUrl}/login`;
    const coursesCount = courses.length;

    // Courses list HTML
    const coursesHtml = courses.length > 0 ? `
      <div style="margin: 22px 0 10px 0;">
        <p style="margin: 0 0 10px 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: #166534;">
          🎓 Unlocked Course Access (${coursesCount} ${coursesCount === 1 ? "Course" : "Courses"})
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border: 1px solid #dce8dd; border-radius: 14px; background-color: #f7faf7; overflow: hidden;">
          ${courses.map((c, i) => `
            <tr>
              <td style="padding: 12px 16px; border-bottom: ${i === courses.length - 1 ? "none" : "1px solid #e3ede4"}; font-size: 13px; color: #0b291b;">
                <strong>${i + 1}. ${escapeHtml(c.title)}</strong>
                ${c.slug ? `
                  <div style="margin-top: 4px;">
                    <a href="${appUrl}/learn/${c.slug}/main-video" style="color: #166534; font-size: 11px; font-weight: 700; text-decoration: none;">
                      &rarr; Open Lessons &amp; PDF Notes
                    </a>
                  </div>
                ` : ""}
              </td>
            </tr>
          `).join("")}
        </table>
      </div>
    ` : "";

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to Charan Organics Academy</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f8f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f5f8f5; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 26px; overflow: hidden; box-shadow: 0 6px 24px rgba(0,0,0,0.07); border: 1px solid #e2ebe0;">
          
          <!-- Header Banner -->
          <tr>
            <td style="background-color: #0b291b; padding: 34px 28px 26px 28px; text-align: center; border-bottom: 3px solid #10b981;">
              <img src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png" alt="Charan Organics Logo" width="70" height="70" style="display: block; margin: 0 auto 12px auto; border-radius: 16px; border: 2px solid rgba(255,255,255,0.25); background-color: #ffffff;" />
              <h1 style="color: #ffffff; margin: 0; font-size: 23px; font-weight: 900; letter-spacing: -0.5px;">Charan Organics Academy</h1>
              <p style="color: #a7f3d0; margin: 6px 0 0 0; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.4px;">Official Student Account &bull; Access Credentials</p>
            </td>
          </tr>

          <!-- Sub-header Details -->
          <tr>
            <td style="background-color: #071f14; padding: 10px 28px; color: #d1fae5; font-size: 11px; font-weight: 600;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="color: #9cd6ba;">Student: <span style="color: #ffffff; font-weight: 700;">${escapeHtml(studentEmail)}</span></td>
                  <td style="text-align: right; color: #9cd6ba;">Date: <span style="color: #ffffff; font-weight: 700;">${issueDate}</span></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 32px 28px 24px 28px;">
              <h2 style="color: #0b291b; margin: 0 0 10px 0; font-size: 20px; font-weight: 800;">
                Welcome, ${escapeHtml(studentName || "Student")}! 🎉
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 16px 0;">
                Your student account has been created at <strong>Charan Organics Academy</strong>. You now have access to our online LMS platform for formulation workshops, step-by-step video lessons, and downloadable formulation handbooks.
              </p>

              <!-- Credentials Box -->
              <div style="background-color: #f7faf7; border: 2px solid #10b981; border-radius: 18px; padding: 22px 24px; margin: 24px 0;">
                <p style="margin: 0 0 14px 0; font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: 1.2px; color: #065f46;">
                  🔐 Your Account Login Credentials
                </p>

                <table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom: 8px;">
                  <tr>
                    <td style="padding: 6px 0; font-size: 12px; color: #4b5563; width: 130px;">
                      <strong>Email Address:</strong>
                    </td>
                    <td style="padding: 6px 0; font-size: 13px; color: #0b291b; font-weight: 700;">
                      ${escapeHtml(studentEmail)}
                    </td>
                  </tr>
                  <tr>
                    <td style="padding: 6px 0; font-size: 12px; color: #4b5563;">
                      <strong>Temporary Password:</strong>
                    </td>
                    <td style="padding: 6px 0;">
                      <span style="font-family: monospace, Courier, sans-serif; font-size: 16px; font-weight: 900; background-color: #e6f4ea; border: 1px solid #a7f3d0; color: #047857; padding: 4px 10px; border-radius: 8px; letter-spacing: 1px;">
                        ${escapeHtml(password)}
                      </span>
                    </td>
                  </tr>
                </table>

                <p style="margin: 10px 0 0 0; font-size: 11px; color: #6b7280;">
                  Tip: You can change your password anytime after logging in via Account Settings.
                </p>
              </div>

              <!-- Login CTA Button -->
              <div style="text-align: center; margin: 28px 0;">
                <a href="${loginUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #166534; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 800; padding: 16px 38px; border-radius: 50px; display: inline-block; box-shadow: 0 4px 16px rgba(22, 101, 52, 0.35); letter-spacing: 0.3px;">
                  Login to Academy Portal &rarr;
                </a>
              </div>

              <!-- Unlocked Courses (if any) -->
              ${coursesHtml}

              ${adminNote ? `
              <!-- Admin Note -->
              <div style="background-color: #fefce8; border: 1px solid #fef08a; border-radius: 14px; padding: 14px 18px; margin: 20px 0; font-size: 12px; color: #854d0e;">
                <strong>Note from Academy:</strong> ${escapeHtml(adminNote)}
              </div>
              ` : ""}

              <!-- Getting Started Steps -->
              <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 16px; padding: 18px 20px; margin-top: 24px;">
                <div style="color: #065f46; font-weight: 800; font-size: 13px; margin-bottom: 8px;">
                  🚀 Quick Steps to Get Started:
                </div>
                <ol style="margin: 0; padding-left: 20px; color: #047857; font-size: 12px; line-height: 1.7;">
                  <li>Click the <strong>Login to Academy Portal</strong> button above.</li>
                  <li>Sign in using your email and the temporary password provided above.</li>
                  <li>Open your <strong>Dashboard</strong> to access your enrolled course videos and formulation handbooks.</li>
                </ol>
              </div>

              <!-- Fallback Direct Link -->
              <div style="border-top: 1px dashed #cbdad0; padding-top: 16px; margin-top: 24px;">
                <div style="font-size: 11px; color: #6b7280; margin-bottom: 6px; font-weight: 600;">
                  Login Link:
                </div>
                <div style="font-size: 11px; color: #166534; word-break: break-all; background-color: #f7faf7; padding: 10px 14px; border-radius: 10px; font-family: monospace; border: 1px solid #dce8dd;">
                  ${escapeHtml(loginUrl)}
                </div>
              </div>

              <!-- Support Desk -->
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color: #f7faf5; border-radius: 14px; border: 1px solid #dce8dd; padding: 14px; margin-top: 24px;">
                <tr>
                  <td style="font-size: 11px; color: #4b5563; line-height: 1.6; text-align: center;">
                    Need help? WhatsApp: <a href="https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}" style="color: #166534; font-weight: 800; text-decoration: none;">+91 ${PAYMENT_CONFIG.supportPhone}</a> &nbsp;|&nbsp;
                    Email: <a href="mailto:orders@charanorganics.com" style="color: #166534; font-weight: 700; text-decoration: none;">orders@charanorganics.com</a>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Legal Footer -->
          <tr>
            <td style="background-color: #edf3ec; padding: 22px 28px; border-top: 1px solid #dce8dd; text-align: center;">
              <p style="color: #0b291b; font-size: 12px; font-weight: 800; margin: 0 0 4px 0;">
                Charan Organics Academy
              </p>
              <p style="color: #6b7280; font-size: 10px; line-height: 1.4; margin: 0 0 6px 0;">
                India's Premier Academy for Organic Cosmetic Chemistry, Botanical Extractions, and Soapmaking
              </p>
              <p style="color: #9ca3af; font-size: 10px; margin: 0;">
                &copy; ${new Date().getFullYear()} Charan Organics Academy. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const data = await resend.emails.send({
      from: fromSender,
      to: [studentEmail],
      subject: `🎓 Your Charan Organics Academy Account & Login Credentials`,
      html: htmlContent,
    });

    return { success: true, data };
  } catch (error: any) {
    console.error("[Resend] Error sending student credentials email:", error);
    return { success: false, error: error?.message || "Failed to send credentials email" };
  }
}


export interface AdminCourseAccessRequestEmailParams {
  adminEmails: string | string[];
  studentName?: string;
  studentEmail: string;
  courseTitles: string;
  amount: number;
  utrNumber?: string | null;
  paymentProofUrl?: string | null;
  requestId?: string;
  appUrl?: string;
}

/**
 * Sends an urgent notification email to the admin when a student requests
 * course access or submits UPI / payment proof.
 */
export async function sendAdminCourseAccessRequestEmail({
  adminEmails,
  studentName,
  studentEmail,
  courseTitles,
  amount,
  utrNumber,
  paymentProofUrl,
  requestId,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://learn.charanorganics.com"),
}: AdminCourseAccessRequestEmailParams) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.warn("[Resend] RESEND_API_KEY is not configured. Admin email alert skipped.");
    return {
      success: false,
      error: "RESEND_API_KEY not configured. Please add RESEND_API_KEY to your .env.local file.",
    };
  }

  // Parse recipient list
  const recipients = (Array.isArray(adminEmails) ? adminEmails : adminEmails.split(","))
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@") && e.includes("."));

  if (recipients.length === 0) {
    return { success: false, error: "No valid admin recipient emails provided." };
  }

  try {
    const resend = new Resend(apiKey);
    const fromSender = getEmailFromAddress();

    const issueDate = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });

    const approvalPortalUrl = `${appUrl}/admin/enrollments?tab=pending&search=${encodeURIComponent(studentEmail)}`;

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>New Course Access Request - Action Required</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f2; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 26px; overflow: hidden; box-shadow: 0 6px 26px rgba(0,0,0,0.08); border: 1px solid #dce8dd;">
          
          <!-- Admin Alert Header -->
          <tr>
            <td style="background-color: #0b291b; padding: 32px 28px 24px 28px; text-align: center; border-bottom: 3px solid #f59e0b;">
              <img src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png" alt="Charan Organics Logo" width="65" height="65" style="display: block; margin: 0 auto 12px auto; border-radius: 14px; border: 2px solid rgba(255,255,255,0.25); background-color: #ffffff;" />
              <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 900; letter-spacing: -0.5px;">Charan Organics Academy</h1>
              <p style="color: #fde68a; margin: 6px 0 0 0; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.4px;">
                🔔 Action Required &bull; New Course Access Request
              </p>
            </td>
          </tr>

          <!-- Document Sub-Header Bar -->
          <tr>
            <td style="background-color: #071f14; padding: 10px 28px; color: #d1fae5; font-size: 11px; font-weight: 600;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="color: #9cd6ba;">Student: <span style="color: #ffffff; font-weight: 700;">${escapeHtml(studentEmail)}</span></td>
                  <td style="text-align: right; color: #9cd6ba;">Received: <span style="color: #ffffff; font-weight: 700;">${issueDate} IST</span></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding: 28px 28px 24px 28px;">
              <h2 style="color: #0b291b; margin: 0 0 10px 0; font-size: 19px; font-weight: 800;">
                A student has submitted an enrollment request!
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 20px 0;">
                Please review the payment details below and approve or reject access in the academy admin panel.
              </p>

              <!-- Request Details Box -->
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8faf7; border: 1px solid #dce8dd; border-radius: 18px; overflow: hidden; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #e3ede4; font-size: 13px;">
                    <strong style="color: #166534; display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px;">Student Name &amp; Email</strong>
                    <span style="font-size: 14px; font-weight: 800; color: #0b291b;">${escapeHtml(studentName || "Academy Student")}</span>
                    <br>
                    <span style="font-family: monospace; color: #4b5563; font-size: 12px;">${escapeHtml(studentEmail)}</span>
                  </td>
                </tr>

                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #e3ede4; font-size: 13px;">
                    <strong style="color: #166534; display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px;">Requested Course(s)</strong>
                    <span style="font-size: 14px; font-weight: 800; color: #0b291b;">${escapeHtml(courseTitles)}</span>
                  </td>
                </tr>

                <tr>
                  <td style="padding: 16px 20px; border-bottom: 1px solid #e3ede4; font-size: 13px;">
                    <table width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="50%">
                          <strong style="color: #166534; display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px;">Amount Payable</strong>
                          <span style="font-size: 18px; font-weight: 900; color: #047857;">₹${amount}</span>
                        </td>
                        <td width="50%">
                          <strong style="color: #166534; display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 4px;">UPI / UTR Number</strong>
                          <span style="font-family: monospace; font-size: 14px; font-weight: 800; color: #0b291b; background-color: #e6f4ea; padding: 2px 8px; border-radius: 6px;">
                            ${escapeHtml(utrNumber || "None Provided")}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>

                ${paymentProofUrl ? `
                <tr>
                  <td style="padding: 16px 20px; font-size: 13px;">
                    <strong style="color: #166534; display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 8px;">Attached Payment Screenshot Proof</strong>
                    <a href="${paymentProofUrl}" target="_blank" rel="noopener noreferrer" style="color: #166534; font-weight: 700; text-decoration: underline; font-size: 13px;">
                      🖼️ Click to View Full Resolution Payment Screenshot &rarr;
                    </a>
                  </td>
                </tr>
                ` : ""}
              </table>

              <!-- Big Direct Action Button -->
              <div style="text-align: center; margin: 26px 0 24px 0;">
                <a href="${approvalPortalUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #166534; color: #ffffff; text-decoration: none; font-size: 15px; font-weight: 800; padding: 16px 36px; border-radius: 50px; display: inline-block; box-shadow: 0 4px 16px rgba(22, 101, 52, 0.35); letter-spacing: 0.3px;">
                  Review &amp; Approve in Admin Panel &rarr;
                </a>
              </div>

              <p style="text-align: center; font-size: 12px; color: #6b7280; margin: 0 0 16px 0;">
                Clicking the button above opens the Enrollments tab directly with this student pre-selected.
              </p>

              <!-- Quick Tip Box -->
              <div style="background-color: #fefce8; border: 1px solid #fef08a; border-radius: 14px; padding: 14px 18px; font-size: 12px; color: #854d0e; line-height: 1.55;">
                <strong>💡 Verification Tip:</strong> Verify the UTR / transaction ID in your business banking or ICICI UPI merchant app before clicking Approve. Once approved, the student will automatically receive their course unlock receipt and access will activate immediately!
              </div>

            </td>
          </tr>

          <!-- Admin Footer -->
          <tr>
            <td style="background-color: #edf3ec; padding: 20px 28px; border-top: 1px solid #dce8dd; text-align: center;">
              <p style="color: #0b291b; font-size: 12px; font-weight: 800; margin: 0 0 4px 0;">
                Charan Organics Academy Admin Alert System
              </p>
              <p style="color: #6b7280; font-size: 10px; line-height: 1.4; margin: 0;">
                This automated message was sent to admin recipient(s): ${escapeHtml(recipients.join(", "))}.
                <br>You can update your admin notification email anytime in the Admin Panel.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const data = await resend.emails.send({
      from: fromSender,
      to: recipients,
      subject: `🔔 New Course Access Request: ${courseTitles} (${studentName || studentEmail})`,
      html: htmlContent,
    });

    return { success: true, data };
  } catch (error: any) {
    console.error("[sendAdminCourseAccessRequestEmail] Resend error:", error);
    return { success: false, error: error?.message || "Failed to send admin notification email" };
  }
}


export interface CourseAccessGrantedEmailItem {
  id: string;
  title: string;
  slug?: string;
  thumbnail_url?: string | null;
  durationLabel?: string;
  expiresAt?: string | null;
  whatsappGroupLink?: string | null;
  isUpcoming?: boolean;
}

export interface CourseAccessGrantedEmailParams {
  studentEmail: string;
  studentName?: string;
  courses: CourseAccessGrantedEmailItem[];
  activatedAt?: string;
  isFromSignupClaim?: boolean;
  appUrl?: string;
}

/**
 * Sends a notification email when a student receives access to one or more courses
 * (either granted directly by admin OR automatically unlocked upon account creation).
 */
export async function sendCourseAccessGrantedEmail({
  studentEmail,
  studentName,
  courses,
  activatedAt = new Date().toISOString(),
  isFromSignupClaim = false,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://learn.charanorganics.com"),
}: CourseAccessGrantedEmailParams) {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    console.warn("[Resend] RESEND_API_KEY is not configured. Course access email skipped.");
    return {
      success: false,
      error: "RESEND_API_KEY not configured.",
    };
  }

  if (!studentEmail || !studentEmail.includes("@") || courses.length === 0) {
    return { success: false, error: "Invalid email or empty course list." };
  }

  try {
    const resend = new Resend(apiKey);
    const fromSender = getEmailFromAddress();

    const activatedFormatted = new Date(activatedAt).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });

    const myCoursesUrl = `${appUrl}/dashboard/courses`;
    const courseTitlesSummary = courses.map((c) => c.title).join(", ");

    const coursesCardsHtml = courses
      .map((c, idx) => {
        const directLearnUrl = `${appUrl}/learn/${c.slug || c.id}/main-video`;
        const expiryFormatted = c.expiresAt
          ? new Date(c.expiresAt).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            })
          : null;

        const validityText = expiryFormatted
          ? `${escapeHtml(c.durationLabel || "Limited Access")} &bull; Valid until ${escapeHtml(expiryFormatted)} IST`
          : escapeHtml(c.durationLabel || "Lifetime Access");

        return `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8faf7; border: 1px solid #dbe7df; border-radius: 16px; margin-bottom: 14px;">
          <tr>
            <td style="padding: 18px 20px;">
              <div style="margin-bottom: 6px;">
                <span style="display: inline-block; background-color: #ecfdf5; color: #065f46; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; padding: 3px 9px; border-radius: 20px; border: 1px solid #a7f3d0;">
                  Course #${idx + 1} &bull; Unlocked in Your Account
                </span>
              </div>
              <h3 style="margin: 0 0 6px 0; color: #0b291b; font-size: 16px; font-weight: 800;">
                ${escapeHtml(c.title)}
              </h3>
              <p style="margin: 0 0 12px 0; font-size: 12px; color: #047857; font-weight: 700;">
                ⏱️ Access Validity: ${validityText}
              </p>
              <a href="${directLearnUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #166534; color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 800; padding: 10px 22px; border-radius: 50px; display: inline-block; margin-right: 8px;">
                ${c.isUpcoming ? "View Course Details &rarr;" : "&#9654; Start Watching Course &rarr;"}
              </a>
              ${
                c.whatsappGroupLink
                  ? `<a href="${escapeHtml(c.whatsappGroupLink)}" target="_blank" rel="noopener noreferrer" style="background-color: #008069; color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 600; padding: 10px 20px; border-radius: 50px; display: inline-block; margin-top: 6px;">
                      Join WhatsApp Group &rarr;
                    </a>
                    <div style="font-size: 11px; color: #4b5563; margin-top: 6px; word-break: break-all;">
                      WhatsApp Group Link: <a href="${escapeHtml(c.whatsappGroupLink)}" style="color: #166534;">${escapeHtml(c.whatsappGroupLink)}</a>
                    </div>`
                  : ""
              }
            </td>
          </tr>
        </table>`;
      })
      .join("");

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Course Access Unlocked - Charan Organics Academy</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f4f7f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f4f7f2; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #ffffff; border-radius: 26px; overflow: hidden; box-shadow: 0 6px 26px rgba(0,0,0,0.08); border: 1px solid #dce8dd;">

          <tr>
            <td style="background-color: #0b291b; padding: 32px 28px 24px 28px; text-align: center; border-bottom: 3px solid #10b981;">
              <img src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png" alt="Charan Organics Logo" width="66" height="66" style="display: block; margin: 0 auto 12px auto; border-radius: 14px; border: 2px solid rgba(255,255,255,0.25); background-color: #ffffff;" />
              <h1 style="color: #ffffff; margin: 0; font-size: 22px; font-weight: 900; letter-spacing: -0.5px;">Charan Organics Academy</h1>
              <p style="color: #a7f3d0; margin: 6px 0 0 0; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.4px;">
                🎓 Course Access Activated
              </p>
            </td>
          </tr>

          <tr>
            <td style="background-color: #071f14; padding: 10px 28px; color: #d1fae5; font-size: 11px; font-weight: 600;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="color: #9cd6ba;">Account: <span style="color: #ffffff; font-weight: 700;">${escapeHtml(studentEmail)}</span></td>
                  <td style="text-align: right; color: #9cd6ba;">Activated: <span style="color: #ffffff; font-weight: 700;">${escapeHtml(activatedFormatted)} IST</span></td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding: 30px 28px 24px 28px;">
              <h2 style="color: #0b291b; margin: 0 0 10px 0; font-size: 20px; font-weight: 800;">
                Congratulations ${escapeHtml(studentName || "Learner")}! 🎉
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 20px 0;">
                ${
                  isFromSignupClaim
                    ? "Welcome to <strong>Charan Organics Academy</strong>! Since your account is now created, your pre-approved course access has been automatically activated and added to your <strong>My Courses</strong> library starting right now."
                    : "You have been granted full access to the following course(s) at <strong>Charan Organics Academy</strong>. It is now available in your <strong>My Courses</strong> library!"
                }
              </p>

              ${coursesCardsHtml}

              <div style="text-align: center; margin: 26px 0 12px 0;">
                <a href="${myCoursesUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #0b291b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; padding: 14px 32px; border-radius: 50px; display: inline-block;">
                  Open My Enrolled Courses &rarr;
                </a>
              </div>

              <p style="text-align: center; font-size: 11px; color: #6b7280; margin: 12px 0 0 0;">
                Your access duration starts from <strong>${escapeHtml(activatedFormatted)} IST</strong>.
              </p>
            </td>
          </tr>

          <tr>
            <td style="background-color: #edf3ec; padding: 20px 28px; border-top: 1px solid #dce8dd; text-align: center;">
              <p style="color: #0b291b; font-size: 12px; font-weight: 800; margin: 0 0 4px 0;">
                Charan Organics Academy
              </p>
              <p style="color: #9ca3af; font-size: 10px; margin: 0;">
                &copy; ${new Date().getFullYear()} Charan Organics Academy. All rights reserved.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const data = await resend.emails.send({
      from: fromSender,
      to: [studentEmail],
      subject: `🎉 Course Access Unlocked: ${courseTitlesSummary} | Charan Organics Academy`,
      html: htmlContent,
    });

    return { success: true, data };
  } catch (error: any) {
    console.error("[sendCourseAccessGrantedEmail] Resend error:", error);
    return { success: false, error: error?.message || "Failed to send course access email" };
  }
}

export interface CoursePreEnrollmentInviteEmailParams {
  studentEmail: string;
  courses: {
    id: string;
    title: string;
    slug?: string;
    durationLabel?: string;
  }[];
  note?: string;
  appUrl?: string;
}

/**
 * Sent immediately when an admin reserves/grants course access for an email address
 * that does not yet have a Charan Organics Academy account.
 */
export async function sendCoursePreEnrollmentInviteEmail({
  studentEmail,
  courses,
  note,
  appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://learn.charanorganics.in",
}: CoursePreEnrollmentInviteEmailParams) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("[Resend] RESEND_API_KEY is not configured. Pre-enrollment invite email skipped.");
    return { success: false, error: "RESEND_API_KEY not configured." };
  }

  try {
    const resend = new Resend(apiKey);
    const cleanUrl = appUrl.replace(/\/$/, "");
    const registerUrl = `${cleanUrl}/register?email=${encodeURIComponent(studentEmail)}`;
    const fromSender = getEmailFromAddress();

    const coursesCardsHtml = courses
      .map(
        (course) => `
      <div style="background-color: #f8faf8; border: 1px solid #dce8dd; border-radius: 12px; padding: 16px 18px; margin-bottom: 12px;">
        <p style="color: #0b291b; font-size: 15px; font-weight: 800; margin: 0 0 6px 0;">
          🌿 ${escapeHtml(course.title)}
        </p>
        <p style="color: #4b5563; font-size: 12px; margin: 0;">
          <strong>Access Validity:</strong> ${escapeHtml(course.durationLabel || "Full / Unlimited Access")}
          <span style="color: #15803d; font-weight: 700;"> (starts when you create your account)</span>
        </p>
      </div>`
      )
      .join("");

    const courseTitlesSummary =
      courses.length === 1
        ? courses[0].title
        : `${courses.length} Courses at Charan Organics Academy`;

    const noteHtml = note?.trim()
      ? `<div style="background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 12px 14px; margin: 0 0 18px 0;">
           <p style="color: #92400e; font-size: 12px; margin: 0;">
             <strong>Note / Reference:</strong> ${escapeHtml(note.trim())}
           </p>
         </div>`
      : "";

    const htmlContent = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Your Course Access Is Ready</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f4f7f4; margin: 0; padding: 24px 16px;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; margin: 0 auto;">
    <tr>
      <td>
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 30px rgba(11, 41, 27, 0.08);">
          <tr>
            <td style="background-color: #0b291b; padding: 30px 28px; text-align: center;">
              <p style="color: #6ee7b7; font-size: 11px; font-weight: 800; letter-spacing: 2.5px; text-transform: uppercase; margin: 0 0 8px 0;">
                CHARAN ORGANICS ACADEMY
              </p>
              <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 900; letter-spacing: -0.5px;">
                Course Access Reserved For You! 🎁
              </h1>
              <p style="color: #d1fae5; margin: 8px 0 0 0; font-size: 13px;">
                Create your account with this email to unlock immediately
              </p>
            </td>
          </tr>

          <tr>
            <td style="padding: 30px 28px 24px 28px;">
              <h2 style="color: #0b291b; margin: 0 0 10px 0; font-size: 19px; font-weight: 800;">
                Hello! 👋
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 18px 0;">
                You have been granted access to the following course(s) at <strong>Charan Organics Academy</strong> for <strong>${escapeHtml(studentEmail)}</strong>.
                Since you don&apos;t have an account yet, simply register using this email address and your course(s) will unlock automatically!
              </p>

              ${coursesCardsHtml}
              ${noteHtml}

              <div style="text-align: center; margin: 26px 0 14px 0;">
                <a href="${registerUrl}" target="_blank" rel="noopener noreferrer" style="background-color: #0b291b; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; padding: 14px 32px; border-radius: 50px; display: inline-block;">
                  Create Account &amp; Unlock Course &rarr;
                </a>
              </div>

              <p style="text-align: center; font-size: 11px; color: #6b7280; margin: 12px 0 0 0;">
                Make sure to sign up using <strong>${escapeHtml(studentEmail)}</strong> so your access links automatically.
              </p>
            </td>
          </tr>

          <tr>
            <td style="background-color: #edf3ec; padding: 20px 28px; border-top: 1px solid #dce8dd; text-align: center;">
              <p style="color: #0b291b; font-size: 12px; font-weight: 800; margin: 0 0 4px 0;">
                Charan Organics Academy
              </p>
              <p style="color: #9ca3af; font-size: 10px; margin: 0;">
                &copy; ${new Date().getFullYear()} Charan Organics Academy. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `;

    const data = await resend.emails.send({
      from: fromSender,
      to: [studentEmail],
      subject: `🎁 Course Access Ready: ${courseTitlesSummary} — Create Your Account`,
      html: htmlContent,
    });

    return { success: true, data };
  } catch (error: any) {
    console.error("[sendCoursePreEnrollmentInviteEmail] Resend error:", error);
    return { success: false, error: error?.message || "Failed to send course invite email" };
  }
}
