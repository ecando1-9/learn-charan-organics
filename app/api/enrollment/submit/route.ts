import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureLmsProfile } from "@/lib/supabase/profile";
import { PAYMENT_CONFIG } from "@/lib/payment-config";
import { sendAdminCourseAccessRequestEmail } from "@/lib/email";
import { getAdminNotificationEmails, getAdminNotificationSettings } from "@/lib/admin-settings";
import { insertEnrollmentRequestWithDurations } from "@/lib/enrollment-expiry";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Please sign in or register to link your enrollment to your student account." },
        { status: 401 }
      );
    }

    // Sync profile non-blocking
    ensureLmsProfile(user).catch((e) => console.warn("[api/enrollment/submit] Profile notice:", e?.message));

    const formData = await request.formData();
    const courseIds = formData.getAll("course_ids") as string[];
    const courseTitles = (formData.get("course_titles") as string) || "Course Masterclass";
    const amount = Number(formData.get("amount")) || 0;
    const utrNumber = ((formData.get("utr_number") as string) || "").trim() || null;
    const selectedAll = formData.get("selected_all") === "true";
    const proofFile = formData.get("proof_file") as File | null;
    const rawDurations = formData.get("course_durations") as string | null;
    let parsedCourseDurations: Record<string, any> | null = null;
    if (rawDurations) {
      try {
        const p = JSON.parse(rawDurations);
        if (p && typeof p === "object") parsedCourseDurations = p;
      } catch {
        // ignore invalid JSON
      }
    }

    if (courseIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "Please select at least one course to enroll." },
        { status: 400 }
      );
    }

    if (!utrNumber && (!proofFile || proofFile.size === 0)) {
      return NextResponse.json(
        { success: false, error: "Please enter your 12-digit UPI / UTR number or attach a payment screenshot." },
        { status: 400 }
      );
    }

    let paymentProofUrl: string | null = null;
    const admin = createAdminClient();

    // Fast screenshot upload with 6s timeout race to guarantee mobile responsiveness
    if (proofFile && proofFile.size > 0) {
      try {
        const ext = proofFile.name.split(".").pop() || "jpg";
        const sanitizedExt = ext.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "jpg";
        const path = `${user.id}/${Date.now()}.${sanitizedExt}`;

        const arrayBuffer = await proofFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        const uploadPromise = admin.storage
          .from("payment-proofs")
          .upload(path, buffer, {
            contentType: proofFile.type || "image/jpeg",
            upsert: true,
          });

        const timeoutPromise = new Promise<{ error: Error }>((_, reject) =>
          setTimeout(() => reject(new Error("Storage upload timeout")), 6000)
        );

        const res: any = await Promise.race([uploadPromise, timeoutPromise]).catch((e) => ({
          error: e,
        }));

        if (res && !res.error) {
          const { data: urlData } = admin.storage.from("payment-proofs").getPublicUrl(path);
          paymentProofUrl = urlData?.publicUrl || null;
        }
      } catch (uploadEx: any) {
        console.warn("[api/enrollment/submit] File upload exception:", uploadEx?.message || uploadEx);
      }
    }

    // Insert enrollment request into database (with per-course duration metadata)
    const insertRes = await insertEnrollmentRequestWithDurations(
      admin,
      {
        user_id: user.id,
        course_title: courseTitles,
        course_ids: courseIds,
        amount_inr: amount,
        upi_id: PAYMENT_CONFIG.upiId,
        utr_number: utrNumber,
        payment_proof_url: paymentProofUrl,
        selected_all: selectedAll,
        status: "pending",
      },
      parsedCourseDurations
    );

    if (insertRes.error) {
      console.error("[api/enrollment/submit] DB insert error:", insertRes.error);
      return NextResponse.json(
        { success: false, error: insertRes.error || "Could not save enrollment request." },
        { status: 500 }
      );
    }

    // Alert Admin via Email about the new course access request
    try {
      const adminSettings = await getAdminNotificationSettings();
      if (adminSettings.emailOnCourseRequest !== false) {
        const adminEmails = await getAdminNotificationEmails();
        if (adminEmails && adminEmails.length > 0) {
          const studentName =
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            (user.email ? user.email.split("@")[0] : "Student");

          await sendAdminCourseAccessRequestEmail({
            adminEmails,
            studentName,
            studentEmail: user.email || "",
            courseTitles: courseTitles || "Course Enrollment Request",
            amount,
            utrNumber,
            paymentProofUrl,
            requestId: insertRes.id,
          }).catch((err) =>
            console.warn("[api/enrollment/submit] Admin email alert error:", err?.message)
          );
        }
      }
    } catch (mailEx) {
      console.warn("[api/enrollment/submit] Admin notification error:", mailEx);
    }

    return NextResponse.json({
      success: true,
      message: "Enrollment request submitted successfully!",
      utr: utrNumber,
    });
  } catch (error: any) {
    console.error("[api/enrollment/submit] Unexpected error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "An unexpected error occurred while submitting." },
      { status: 500 }
    );
  }
}
