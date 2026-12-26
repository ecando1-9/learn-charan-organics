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
  whatsappGroupLink?: string | null;
  isUpcoming?: boolean;
  launchDate?: string | null;
}

export interface EnrollmentApprovalEmailParams {
  studentEmail: string;
  studentName: string;
  courses: CourseUnlockedItem[];
  totalAmount: number;
  utrNumber?: string | null;
  requestId?: string;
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
  courses,
  totalAmount,
  utrNumber,
  requestId,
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

    const invoiceRef = requestId
      ? `COA-ENR-${requestId.slice(0, 8).toUpperCase()}`
      : `COA-ENR-${Date.now().toString(36).toUpperCase()}`;

    const issueDate = new Date().toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const studentConsoleLink = `${appUrl}/dashboard`;
    const coursesDashboardLink = `${appUrl}/dashboard/courses`;
    const certificatesDashboardLink = `${appUrl}/dashboard/certificates`;
    const communityLink = `${appUrl}/community`;

    const whatsappCourses = courses.filter((c) => Boolean(c.whatsappGroupLink));
    const whatsappBannerHtml =
      whatsappCourses.length > 0
        ? `
              <!-- Official Batch WhatsApp Group Invite Box -->
              <div style="background-color: #ecfdf5; border: 2px solid #25D366; border-radius: 18px; padding: 20px 22px; margin-bottom: 26px;">
                <div style="color: #065f46; font-weight: 900; font-size: 13px; text-transform: uppercase; letter-spacing: 0.7px; margin-bottom: 8px;">
                  &#128172; Join Your Batch WhatsApp Group
                </div>
                <p style="color: #047857; font-size: 13px; line-height: 1.55; margin: 0 0 14px 0;">
                  You now have private access to the official WhatsApp group for updates, launch alerts, and faculty support:
                </p>
                ${whatsappCourses
                  .map(
                    (c) => `
                  <div style="margin-bottom: 10px;">
                    <div style="font-size: 13px; font-weight: 800; color: #0b291b; margin-bottom: 6px;">${escapeHtml(c.title)}</div>
                    <a href="${escapeHtml(c.whatsappGroupLink!)}" target="_blank" rel="noopener noreferrer" style="background-color: #25D366; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 800; padding: 11px 22px; border-radius: 50px; display: inline-block;">
                      Join WhatsApp Group &rarr;
                    </a>
                    <div style="font-size: 11px; color: #4b5563; margin-top: 4px; word-break: break-all;">
                      Link: <a href="${escapeHtml(c.whatsappGroupLink!)}" style="color: #166534;">${escapeHtml(c.whatsappGroupLink!)}</a>
                    </div>
                  </div>`
                  )
                  .join("")}
              </div>
        `
        : "";

    // Corporate Course Cards HTML with Direct Action Buttons
    const coursesListHtml = courses
      .map((c, index) => {
        const directCourseUrl = `${appUrl}/learn/${c.slug || c.id}/main-video`;
        const overviewCourseUrl = `${appUrl}/courses/${c.slug || c.id}`;
        const thumbnailSrc =
          c.thumbnail_url ||
          "https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png";

        return `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #ffffff; border: 1px solid #dbe7df; border-radius: 18px; margin-bottom: 18px; box-shadow: 0 4px 12px rgba(0,0,0,0.03);">
          <tr>
            <td style="padding: 22px;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <!-- Thumbnail -->
                  <td width="76" style="vertical-align: top; padding-right: 18px;">
                    <img src="${escapeHtml(thumbnailSrc)}" alt="${escapeHtml(c.title)}" width="76" height="76" style="width: 76px; height: 76px; object-fit: cover; border-radius: 16px; display: block; border: 1px solid #dce8dd;" />
                  </td>

                  <!-- Details -->
                  <td style="vertical-align: top;">
                    <div style="margin-bottom: 5px;">
                      <span style="display: inline-block; background-color: #ecfdf5; color: #065f46; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; padding: 3px 9px; border-radius: 20px; border: 1px solid #a7f3d0;">
                        Course #${index + 1} &bull; Verified Active License
                      </span>
                    </div>
                    <h3 style="margin: 0 0 6px 0; color: #0b291b; font-size: 17px; font-weight: 800; line-height: 1.3;">
                      ${escapeHtml(c.title)}
                    </h3>
                    <div style="font-size: 12px; color: #4b5563; line-height: 1.6; margin-bottom: 14px;">
                      &bull; 🎬 <strong>Video Masterclass:</strong> Ultra-HD laboratory formulation procedures<br>
                      &bull; 📄 <strong>Formulation Manual:</strong> Printable PDF batch recipe sheets &amp; safety checklists<br>
                      &bull; 🎓 <strong>Accredited Certificate:</strong> Verifiable digital certificate of completion
                    </div>

                    <!-- Direct Launch CTA Buttons -->
                    <table cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="border-radius: 50px; background-color: #166534;">
                          <a href="${directCourseUrl}" target="_blank" rel="noopener noreferrer" style="padding: 12px 24px; border-radius: 50px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px; color: #ffffff; font-weight: 800; text-decoration: none; display: inline-block; letter-spacing: 0.3px;">
                            ${c.isUpcoming ? "View Course Details &rarr;" : "&#9654; Launch Course Player &rarr;"}
                          </a>
                        </td>
                        ${c.whatsappGroupLink ? `<td style="padding-left: 10px;"><a href="${escapeHtml(c.whatsappGroupLink)}" target="_blank" rel="noopener noreferrer" style="padding: 12px 20px; border-radius: 50px; background-color: #25D366; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 12px; color: #ffffff; font-weight: 800; text-decoration: none; display: inline-block;">Join WhatsApp Group &rarr;</a></td>` : `<td style="padding-left: 14px;"><a href="${overviewCourseUrl}" target="_blank" rel="noopener noreferrer" style="font-size: 12px; color: #166534; font-weight: 700; text-decoration: underline;">View Curriculum &amp; Notes &rarr;</a></td>`}
                      </tr>
                    </table>
                  </td>

                  <!-- Price / Value -->
                  <td width="90" style="vertical-align: top; text-align: right; padding-left: 10px;">
                    <span style="font-size: 15px; font-weight: 900; color: #166534;">
                      ${c.price ? `&#8377;${c.price.toLocaleString("en-IN")}` : "Full Access"}
                    </span>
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
  <title>Official Admission & Course License - Charan Organics Academy</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f8f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1f2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f5f8f5; padding: 32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" max-width="640" style="max-width: 640px; background-color: #ffffff; border-radius: 26px; overflow: hidden; box-shadow: 0 6px 24px rgba(0,0,0,0.07); border: 1px solid #e2ebe0;">
          
          <!-- Corporate Header Banner -->
          <tr>
            <td style="background-color: #0b291b; padding: 38px 32px 32px 32px; text-align: center; border-bottom: 3px solid #10b981;">
              <img src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png" alt="Charan Organics Logo" width="76" height="76" style="display: block; margin: 0 auto 14px auto; border-radius: 16px; border: 2px solid rgba(255,255,255,0.25); background-color: #ffffff;" />
              <h1 style="color: #ffffff; margin: 0; font-size: 25px; font-weight: 900; letter-spacing: -0.5px;">Charan Organics Academy</h1>
              <p style="color: #a7f3d0; margin: 6px 0 0 0; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.4px;">Official Admission Confirmation &amp; Course License</p>
            </td>
          </tr>

          <!-- Document Sub-Header Bar -->
          <tr>
            <td style="background-color: #071f14; padding: 11px 32px; color: #d1fae5; font-size: 11px; font-weight: 600;">
              <table width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="color: #9cd6ba;">Admission Ref: <span style="color: #ffffff; font-family: monospace; font-weight: 700;">${invoiceRef}</span></td>
                  <td style="text-align: right; color: #9cd6ba;">Issued: <span style="color: #ffffff; font-weight: 700;">${issueDate}</span></td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Body Content -->
          <tr>
            <td style="padding: 34px 32px 22px 32px;">
              
              <!-- Verification Success Banner -->
              <div style="background-color: #ecfdf5; border: 1px solid #a7f3d0; border-radius: 16px; padding: 16px 20px; margin-bottom: 26px;">
                <table width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td width="36" style="vertical-align: top; font-size: 26px;">
                      ✅
                    </td>
                    <td style="vertical-align: top; padding-left: 10px;">
                      <div style="color: #065f46; font-weight: 900; font-size: 15px;">Payment Verified &amp; Course Access Unlocked</div>
                      <div style="color: #047857; font-size: 12px; margin-top: 3px; line-height: 1.5;">
                        Your payment has been successfully approved by the admissions desk. Full video masterclasses, downloadable formulation notes, and certificates are now active on your student profile.
                      </div>
                    </td>
                  </tr>
                </table>
              </div>

              <!-- Student Greeting -->
              <h2 style="color: #0b291b; margin: 0 0 10px 0; font-size: 21px; font-weight: 800;">
                Dear ${escapeHtml(studentName || "Learner")},
              </h2>
              <p style="color: #4b5563; font-size: 14px; line-height: 1.65; margin: 0 0 24px 0;">
                Welcome to <strong>Charan Organics Academy</strong>! We are thrilled to confirm that your enrollment has been officially accepted. You now hold certified student privileges with unrestricted access to your masterclasses, downloadable formula recipe sheets, and private peer community.
              </p>

              ${whatsappBannerHtml}

              <!-- Corporate Enrollment Receipt / Invoice Box -->
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8faf7; border: 1px solid #dbe7df; border-radius: 18px; margin-bottom: 28px; overflow: hidden;">
                <tr>
                  <td style="padding: 14px 22px; border-bottom: 1px solid #e4ece3; background-color: #eef6ed;">
                    <table width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td>
                          <span style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #065f46;">
                            Official Admission &amp; Payment Receipt
                          </span>
                        </td>
                        <td style="text-align: right;">
                          <span style="font-size: 11px; font-family: monospace; color: #374151; font-weight: 800;">
                            ${invoiceRef}
                          </span>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 20px 22px;">
                    <table width="100%" cellspacing="0" cellpadding="0">
                      <tr>
                        <td width="50%" style="vertical-align: top; padding-right: 12px;">
                          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; font-weight: 700; margin-bottom: 3px;">
                            Enrolled Student
                          </div>
                          <div style="font-size: 15px; font-weight: 800; color: #0b291b;">
                            ${escapeHtml(studentName || "Student")}
                          </div>
                          <div style="font-size: 12px; color: #4b5563; margin-top: 1px;">
                            Username: <strong>${escapeHtml(studentEmail)}</strong>
                          </div>
                        </td>
                        <td width="50%" style="vertical-align: top; padding-left: 12px;">
                          <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #6b7280; font-weight: 700; margin-bottom: 3px;">
                            Payment Status
                          </div>
                          <div style="font-size: 14px; font-weight: 800; color: #065f46;">
                            &#10003; Verified &amp; Paid (${escapeHtml(paymentGatewayLabel || "Online Payment")})
                          </div>
                          <div style="font-size: 12px; color: #4b5563; margin-top: 1px;">
                            ${utrNumber ? `Ref: <strong style="font-family: monospace;">${escapeHtml(utrNumber)}</strong>` : "Verified Payment"}
                          </div>
                        </td>
                      </tr>
                    </table>

                    <table width="100%" cellspacing="0" cellpadding="0" style="margin-top: 16px; padding-top: 14px; border-top: 1px dashed #cbdad0;">
                      <tr>
                        <td style="font-size: 13px; font-weight: 700; color: #4b5563;">
                          Total Verified Tuition / Enrollment Fee
                        </td>
                        <td style="text-align: right; font-size: 19px; font-weight: 900; color: #0b291b;">
                          &#8377;${totalAmount.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Student Console Quick Navigation Bar -->
              <div style="background-color: #ffffff; border: 1px solid #dce8dd; border-radius: 18px; padding: 20px; margin-bottom: 28px; box-shadow: 0 2px 8px rgba(0,0,0,0.03);">
                <div style="text-align: center; margin-bottom: 16px;">
                  <span style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.8px; color: #166534;">
                    Student Learning Console
                  </span>
                  <h3 style="margin: 4px 0 0 0; color: #0b291b; font-size: 16px; font-weight: 800;">
                    Manage Your Courses, Notes &amp; Certificates
                  </h3>
                </div>

                <div style="text-align: center; margin-bottom: 18px;">
                  <a href="${studentConsoleLink}" style="background-color: #166534; color: #ffffff; text-decoration: none; font-size: 14px; font-weight: 800; padding: 13px 32px; border-radius: 50px; display: inline-block; box-shadow: 0 4px 14px rgba(22, 101, 52, 0.30); letter-spacing: 0.2px;">
                    Open Student Console &rarr;
                  </a>
                </div>

                <!-- 4 Quick Portal Shortcuts -->
                <table width="100%" cellspacing="0" cellpadding="0" style="border-top: 1px solid #edf3ec; padding-top: 14px;">
                  <tr>
                    <td align="center" width="25%" style="padding: 6px;">
                      <a href="${coursesDashboardLink}" style="text-decoration: none; display: block;">
                        <span style="font-size: 18px;">🎓</span>
                        <div style="font-size: 11px; font-weight: 800; color: #0b291b; margin-top: 3px;">My Courses</div>
                      </a>
                    </td>
                    <td align="center" width="25%" style="padding: 6px;">
                      <a href="${coursesDashboardLink}" style="text-decoration: none; display: block;">
                        <span style="font-size: 18px;">📄</span>
                        <div style="font-size: 11px; font-weight: 800; color: #0b291b; margin-top: 3px;">Recipe Notes</div>
                      </a>
                    </td>
                    <td align="center" width="25%" style="padding: 6px;">
                      <a href="${certificatesDashboardLink}" style="text-decoration: none; display: block;">
                        <span style="font-size: 18px;">🏆</span>
                        <div style="font-size: 11px; font-weight: 800; color: #0b291b; margin-top: 3px;">Certificates</div>
                      </a>
                    </td>
                    <td align="center" width="25%" style="padding: 6px;">
                      <a href="${communityLink}" style="text-decoration: none; display: block;">
                        <span style="font-size: 18px;">💬</span>
                        <div style="font-size: 11px; font-weight: 800; color: #0b291b; margin-top: 3px;">Batch Chat</div>
                      </a>
                    </td>
                  </tr>
                </table>
              </div>

              <!-- Unlocked Courses with Direct Launch Links -->
              <div style="margin-bottom: 28px;">
                <div style="margin-bottom: 12px;">
                  <h3 style="margin: 0; color: #0b291b; font-size: 15px; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 800;">
                    Your Unlocked Masterclasses (${courses.length})
                  </h3>
                  <p style="margin: 2px 0 0 0; font-size: 12px; color: #6b7280;">Click below to launch your video modules and download formula sheets.</p>
                </div>

                ${coursesListHtml}
              </div>

              <!-- 3-Step Corporate Onboarding Guide -->
              <div style="background-color: #ffffff; border: 1px solid #e2ebd8; border-radius: 18px; padding: 22px; margin-bottom: 26px;">
                <h4 style="margin: 0 0 14px 0; color: #0b291b; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px;">
                  📘 3 Steps to Begin Your Formulation Training
                </h4>
                <table width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td width="30" style="vertical-align: top; font-size: 16px; padding-bottom: 12px;">1️⃣</td>
                    <td style="padding-bottom: 12px; font-size: 13px; color: #374151; line-height: 1.55;">
                      <strong>Sign In to Your Account:</strong> Visit <a href="${appUrl}/login" style="color: #166534; font-weight: 700;">learn.charanorganics.com</a> using your email (<strong>${escapeHtml(studentEmail)}</strong>).
                    </td>
                  </tr>
                  <tr>
                    <td width="30" style="vertical-align: top; font-size: 16px; padding-bottom: 12px;">2️⃣</td>
                    <td style="padding-bottom: 12px; font-size: 13px; color: #374151; line-height: 1.55;">
                      <strong>Watch Lesson Videos &amp; Download PDFs:</strong> Stream HD laboratory demonstrations at your own pace from your phone, tablet, or laptop. Download printable formulation recipe percentages.
                    </td>
                  </tr>
                  <tr>
                    <td width="30" style="vertical-align: top; font-size: 16px;">3️⃣</td>
                    <td style="font-size: 13px; color: #374151; line-height: 1.55;">
                      <strong>Earn Your Certificate &amp; Ask Questions:</strong> Complete lessons to earn your verifiable Certificate of Completion under <a href="${certificatesDashboardLink}" style="color: #166534; font-weight: 700;">Certificates</a> and ask formulation questions in the <a href="${communityLink}" style="color: #166534; font-weight: 700;">Community</a>.
                    </td>
                  </tr>
                </table>
              </div>

              <!-- Student Helpline & Support Desk -->
              <table width="100%" cellspacing="0" cellpadding="0" style="background-color: #f7faf5; border-radius: 16px; border: 1px solid #dce8dd; padding: 18px; margin-bottom: 22px;">
                <tr>
                  <td style="font-size: 12px; color: #4b5563; line-height: 1.7; text-align: center;">
                    <strong style="color: #0b291b; font-size: 13px;">Academy Student Support &amp; Faculty Desk</strong><br>
                    WhatsApp Helpline: <a href="https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}" style="color: #166534; font-weight: 800; text-decoration: none;">+91 ${PAYMENT_CONFIG.supportPhone}</a> &nbsp;|&nbsp;
                    Phone: <a href="tel:${PAYMENT_CONFIG.supportPhone}" style="color: #166534; font-weight: 800; text-decoration: none;">+91 ${PAYMENT_CONFIG.supportPhone}</a> &nbsp;|&nbsp;
                    Alternate: <a href="tel:${PAYMENT_CONFIG.upiPhoneNumber}" style="color: #166534; font-weight: 800; text-decoration: none;">+91 ${PAYMENT_CONFIG.upiPhoneNumber}</a><br>
                    Official Email: <a href="mailto:orders@charanorganics.com" style="color: #166534; font-weight: 700; text-decoration: none;">orders@charanorganics.com</a> &nbsp;|&nbsp;
                    Operating Hours: Mon &ndash; Sat, 9:00 AM &ndash; 7:00 PM IST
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
                  ? `<a href="${escapeHtml(c.whatsappGroupLink)}" target="_blank" rel="noopener noreferrer" style="background-color: #25D366; color: #ffffff; text-decoration: none; font-size: 12px; font-weight: 800; padding: 10px 20px; border-radius: 50px; display: inline-block; margin-top: 6px;">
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
