export type CourseLevel = "Beginner" | "Intermediate" | "Advanced";

export type Lesson = {
  id?: string;
  slug: string;
  title: string;
  duration: string;
  is_preview?: boolean;
  completed?: boolean;
  videoId: string;
  bunnyVideoId?: string;
  bunnyLibraryId?: string;
  resources: string[];
};

export type Module = {
  title: string;
  lessons: Lesson[];
};

export type CourseDurationVariant = {
  id: string;
  name: string;
  price: number;
  isDefault?: boolean;
  savingsPercent?: number;
  savingsLabel?: string;
  badge?: string;
  monthlyRate?: number;
  isBestValue?: boolean;
};

export type CoursePdfResource = {
  id: string;
  title: string;
  url: string;
  description?: string;
  size?: string;
};

export type CourseAvailabilityStatus = "available" | "upcoming";

export type Course = {
  id?: string;
  slug: string;
  title: string;
  category: string;
  instructor: string;
  rating: number;
  students: number;
  duration: string;
  level: CourseLevel;
  language: string;
  price: number;
  price1Year?: number;
  durationVariants?: CourseDurationVariant[];
  thumbnail: string;
  youtubeUrl?: string;
  pdfUrl?: string;
  pdfResources?: CoursePdfResource[];
  description: string;
  outcomes: string[];
  materials: string[];
  modules: Module[];
  featured?: boolean;
  trending?: boolean;
  isEnrolled?: boolean;
  isFree?: boolean;
  isPremium?: boolean;
  isPending?: boolean;
  pendingUtr?: string | null;
  hasActivePayment?: boolean;
  activePaymentExpiresAt?: string | null;
  createdAt?: string;
  // Upcoming courses & pre-booking
  availabilityStatus?: CourseAvailabilityStatus;
  launchDate?: string | null;
  isUpcoming?: boolean;
  preBookCount?: number;
  whatsappGroupLink?: string | null;
};

export type FreeClass = {
  id: string;
  title: string;
  description: string | null;
  youtube_video_id: string;
  thumbnail_url: string | null;
  sort_order: number;
  published: boolean;
  created_at: string;
};

export type Group = {
  id: string;
  name: string;
  description: string | null;
  cover_image_url: string | null;
  created_by: string | null;
  created_at: string;
  member_count?: number;
};

export type GroupMember = {
  id: string;
  group_id: string;
  user_id: string;
  joined_at: string;
  profile?: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  };
};

export type GroupMessage = {
  id: string;
  group_id: string;
  user_id: string;
  body: string;
  resource_link: string | null;
  file_url?: string | null;
  file_name?: string | null;
  file_type?: string | null;
  created_at: string;
  profile?: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  };
};

// ── Banners & Promotions ──
export type Banner = {
  id: string;
  title: string;
  description?: string | null;
  imageUrl: string;
  imagePublicId?: string | null;
  ctaText?: string;
  ctaLink?: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
};

// ── Announcements ──
export type AnnouncementType = "General" | "Course Announcement" | "Offer" | "Important Notice";

export type Announcement = {
  id: string;
  title: string;
  message: string;
  imageUrl?: string | null;
  imagePublicId?: string | null;
  type: AnnouncementType;
  courseId?: string | null;
  courseTitle?: string | null;
  ctaText?: string;
  ctaLink?: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  priority: number;
  createdAt?: string;
};

// ── Student Reviews with Images ──
export type ReviewImage = {
  url: string;
  publicId?: string;
};

export type StudentReview = {
  id?: string;
  user_id?: string | null;
  name: string;
  role: string;
  quote: string;
  avatar: string;
  rating?: number;
  images?: ReviewImage[];
  published?: boolean;
  created_at?: string;
  isNew?: boolean;
};
