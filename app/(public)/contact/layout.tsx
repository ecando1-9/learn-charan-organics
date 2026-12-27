import { buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Contact Academy Support",
  description:
    "Contact Charan Organics Academy for course inquiries, enrollment support, formulation guidance, WhatsApp helpline (+91 89854 82084), and certificate verification.",
  path: "/contact",
  keywords: [
    "charan organics contact",
    "charan organics whatsapp number",
    "charan organics support",
  ],
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
