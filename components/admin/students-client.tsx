"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, Users, GraduationCap, UserMinus, Sparkles, UserPlus, Phone, MessageCircle } from "lucide-react";
import {
  GrantAccessModal,
  type MinimalCourse,
  type PreEnrollmentItem,
} from "./grant-access-modal";
import { CourseAccessManagerModal } from "./course-access-manager-modal";

type Profile = {
  id: string;
  full_name: string | null;
  email: string;
  phone?: string | null;
  role: string;
  suspended: boolean;
  created_at: string;
  enrollment_count: number;
};

interface StudentsClientProps {
  initialStudents: Profile[];
  courses?: MinimalCourse[];
  pendingPreEnrollments?: PreEnrollmentItem[];
}

export function StudentsClient({
  initialStudents,
  courses = [],
  pendingPreEnrollments = [],
}: StudentsClientProps) {
  const router = useRouter();
  const [students] = useState<Profile[]>(initialStudents);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "enrolled" | "not_enrolled">("all");

  // Grant access modal state
  const [grantModalOpen, setGrantModalOpen] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | undefined>(undefined);
  const [modalTab, setModalTab] = useState<"create_account" | "existing" | "new_email">("create_account");
  const [courseAccessModalOpen, setCourseAccessModalOpen] = useState(false);

  // Stats
  const totalCount = students.length;
  const enrolledCount = students.filter((s) => s.enrollment_count > 0).length;
  const notEnrolledCount = students.filter((s) => s.enrollment_count === 0).length;

  // Filtering
  const filteredStudents = students.filter((student) => {
    const name = student.full_name?.toLowerCase() ?? "";
    const email = student.email.toLowerCase();
    const phone = (student.phone || "").toLowerCase();
    const searchLower = search.toLowerCase();

    const matchesSearch =
      name.includes(searchLower) ||
      email.includes(searchLower) ||
      phone.includes(searchLower);

    if (filter === "enrolled") {
      return matchesSearch && student.enrollment_count > 0;
    }
    if (filter === "not_enrolled") {
      return matchesSearch && student.enrollment_count === 0;
    }
    return matchesSearch;
  });

  return (
    <div className="space-y-6">
      {/* Metrics Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 flex items-center gap-4 border border-forest/5 dark:border-white/5">
          <div className="grid size-12 place-items-center rounded-2xl bg-forest/10 text-forest dark:text-cream">
            <Users size={22} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink/50 dark:text-cream/50">Total Students</p>
            <p className="text-2xl font-black text-forest dark:text-cream">{totalCount}</p>
          </div>
        </div>

        <div className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 flex items-center gap-4 border border-forest/5 dark:border-white/5">
          <div className="grid size-12 place-items-center rounded-2xl bg-leaf/10 text-leaf">
            <GraduationCap size={22} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink/50 dark:text-cream/50">Enrolled Students</p>
            <p className="text-2xl font-black text-forest dark:text-cream">{enrolledCount}</p>
          </div>
        </div>

        <div className="rounded-[2rem] bg-white p-6 shadow-soft dark:bg-white/5 flex items-center gap-4 border border-forest/5 dark:border-white/5">
          <div className="grid size-12 place-items-center rounded-2xl bg-clay/10 text-clay">
            <UserMinus size={22} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-ink/50 dark:text-cream/50">Not Enrolled</p>
            <p className="text-2xl font-black text-forest dark:text-cream">{notEnrolledCount}</p>
          </div>
        </div>
      </div>

      {/* Filters and Search and Grant Action */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <label className="flex flex-1 max-w-md items-center gap-3 rounded-full bg-white px-4 py-3 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
          <Search size={18} className="text-ink/40 dark:text-cream/40" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-transparent text-sm outline-none placeholder:text-ink/40 dark:text-cream dark:placeholder:text-cream/40"
            placeholder="Search students by name, email or mobile…"
          />
          {search && (
            <button onClick={() => setSearch("")} className="text-xs text-ink/40 hover:text-ink dark:text-cream/40 dark:hover:text-cream">
              Clear
            </button>
          )}
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5 rounded-full bg-white p-1 shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
            <button
              onClick={() => setFilter("all")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                filter === "all"
                  ? "bg-forest text-white"
                  : "text-ink/75 hover:bg-forest/5 dark:text-cream/75"
              }`}
            >
              All ({totalCount})
            </button>
            <button
              onClick={() => setFilter("enrolled")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                filter === "enrolled"
                  ? "bg-forest text-white"
                  : "text-ink/75 hover:bg-forest/5 dark:text-cream/75"
              }`}
            >
              Enrolled ({enrolledCount})
            </button>
            <button
              onClick={() => setFilter("not_enrolled")}
              className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                filter === "not_enrolled"
                  ? "bg-forest text-white"
                  : "text-ink/75 hover:bg-forest/5 dark:text-cream/75"
              }`}
            >
              Not Enrolled ({notEnrolledCount})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => setCourseAccessModalOpen(true)}
              className="flex items-center gap-1.5 rounded-full bg-emerald-600/15 border border-emerald-500/35 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white px-4 py-2 text-xs font-black shadow-xs transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <Users size={14} />
              <span>Manage Course Access</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedStudentId(undefined);
                setModalTab("create_account");
                setGrantModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 text-xs font-black shadow-md transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <UserPlus size={14} />
              <span>+ Create Student Account</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSelectedStudentId(undefined);
                setModalTab("existing");
                setGrantModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-4 py-2 text-xs font-bold shadow-md transition active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <Sparkles size={14} />
              <span>+ Grant Course Access</span>
            </button>
          </div>
        </div>
      </div>

      {/* Student List */}
      {filteredStudents.length === 0 ? (
        <div className="rounded-[2rem] bg-white p-10 text-center shadow-soft dark:bg-white/5 border border-forest/5 dark:border-white/5">
          <Users size={40} className="mx-auto text-ink/20 dark:text-cream/20" />
          <p className="mt-4 font-black text-forest dark:text-cream">No students found</p>
          <p className="mt-2 text-sm text-ink/55 dark:text-cream/55">
            Try adjusting your search query or status filters.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredStudents.map((student) => (
            <div
              key={student.id}
              className="grid gap-3 rounded-[1.5rem] bg-white p-4 shadow-soft sm:grid-cols-[auto_1fr_auto_auto] sm:items-center dark:bg-white/5 border border-forest/5 dark:border-white/5"
            >
              {/* Avatar */}
              <div className="grid size-11 shrink-0 place-items-center rounded-full bg-forest/10 text-sm font-black text-forest dark:bg-white/10 dark:text-cream">
                {(student.full_name ?? student.email).charAt(0).toUpperCase()}
              </div>

              {/* Info */}
              <div>
                <h2 className="font-black text-forest dark:text-cream text-base">
                  {student.full_name ?? "No name set"}
                </h2>
                <p className="text-sm text-ink/60 dark:text-cream/60">{student.email}</p>
                {student.phone && (() => {
                  const digits = student.phone.replace(/\D/g, "");
                  const waDigits = digits.length === 10 ? `91${digits}` : digits;
                  return (
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <a
                        href={`tel:${student.phone}`}
                        className="inline-flex items-center gap-1 text-forest dark:text-emerald-300 hover:underline"
                      >
                        <Phone size={12} className="text-leaf" />
                        <span>{student.phone}</span>
                      </a>
                      {waDigits.length >= 10 && (
                        <a
                          href={`https://wa.me/${waDigits}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[#008069] hover:bg-[#016B57] text-white px-2 py-0.5 text-[10px] font-semibold transition"
                        >
                          <MessageCircle size={10} /> WhatsApp
                        </a>
                      )}
                    </div>
                  );
                })()}
                <p className="text-xs text-ink/45 dark:text-cream/45 mt-0.5">
                  <span className={`font-bold ${student.enrollment_count > 0 ? "text-leaf" : "text-clay"}`}>
                    {student.enrollment_count} course{student.enrollment_count !== 1 ? "s" : ""} active
                  </span>
                  &nbsp;·&nbsp; Joined {new Date(student.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </p>
              </div>

              {/* Status */}
              <div className="flex flex-wrap gap-2">
                {student.role === "admin" && (
                  <span className="rounded-full bg-forest/10 px-3 py-1 text-xs font-black text-forest dark:bg-white/10 dark:text-cream">
                    Admin
                  </span>
                )}
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    student.suspended
                      ? "bg-red-50 text-red-500 dark:bg-red-950/30 dark:text-red-400"
                      : "bg-leaf/10 text-leaf"
                  }`}
                >
                  {student.suspended ? "Suspended" : "Active"}
                </span>

                <span
                  className={`rounded-full px-3 py-1 text-xs font-black ${
                    student.enrollment_count > 0
                      ? "bg-leaf/10 text-leaf"
                      : "bg-clay/10 text-clay"
                  }`}
                >
                  {student.enrollment_count > 0 ? "Enrolled" : "Not Enrolled"}
                </span>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStudentId(student.id);
                    setGrantModalOpen(true);
                  }}
                  className="rounded-full bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 px-3.5 py-2 text-xs font-bold hover:bg-emerald-600 hover:text-white transition active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  + Grant Access
                </button>
                <Link
                  href={`/admin/students/${student.id}`}
                  className="rounded-full bg-forest px-4 py-2 text-center text-xs font-bold text-white hover:bg-leaf transition active:scale-95"
                >
                  View Details
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Grant Access Modal */}
      <GrantAccessModal
        isOpen={grantModalOpen}
        onClose={() => {
          setGrantModalOpen(false);
          setSelectedStudentId(undefined);
        }}
        students={students.map((s) => ({
          id: s.id,
          full_name: s.full_name,
          email: s.email,
        }))}
        courses={courses}
        pendingPreEnrollments={pendingPreEnrollments}
        preSelectedStudentId={selectedStudentId}
        initialTab={modalTab}
        onSuccess={() => {
          router.refresh();
        }}
      />

      {/* Per-Course Access & Tag Emails Manager */}
      <CourseAccessManagerModal
        isOpen={courseAccessModalOpen}
        onClose={() => {
          setCourseAccessModalOpen(false);
          router.refresh();
        }}
        courses={courses}
      />
    </div>
  );
}
