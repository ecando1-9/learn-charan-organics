import { JsonLd } from "@/components/seo/json-ld";
import { buildFaqJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Frequently Asked Questions",
  description:
    "Answers about Charan Organics Academy course enrollment, payments, video classroom access, formulation PDFs, certificates, languages (Telugu, Hindi, English), and community support.",
  path: "/faq",
  keywords: [
    "charan organics faq",
    "charan organics course questions",
    "charan organics certificate verification",
  ],
});

const faqStructuredData = [
  {
    question: "How does the course enrollment and payment process work?",
    answer:
      "Choose a course on the enrollment page (/enroll), pick your preferred access duration (6 Months or 1 Year), and complete payment online or via UPI verification. Once confirmed, course access is unlocked on your student dashboard.",
  },
  {
    question: "Can I watch the lessons on mobile, tablet, and desktop?",
    answer:
      "Yes! Charan Organics Academy is fully responsive and optimized for mobile phones (iOS and Android), tablets, laptops, and desktops with real-time progress sync.",
  },
  {
    question: "Are the courses taught in English, Hindi, or Telugu?",
    answer:
      "Classes are taught in clear conversational language with bilingual technical terminology. Each course card clearly specifies its primary language (English, Telugu, or Hindi).",
  },
  {
    question: "How do I earn my Certificate of Completion?",
    answer:
      "Complete at least 70% of the lessons in your enrolled course to automatically unlock your verifiable Certificate of Completion with a unique QR verification code.",
  },
  {
    question: "Is the certificate recognized for starting my own organic brand?",
    answer:
      "Yes. Charan Organics is a registered trademark under The Trademarks Act 1999. Our certificates validate your training in natural cosmetic chemistry, soapmaking, and herbal formulations.",
  },
];

export default function FaqLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd data={buildFaqJsonLd(faqStructuredData)} />
      {children}
    </>
  );
}
