import Link from "next/link";
import { Facebook, Instagram, Mail, MessageCircle, Youtube, ShieldCheck, ExternalLink, CreditCard, Lock } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { PaymentMethodLogos } from "@/components/payment/payment-method-logos";

export function SiteFooter() {
  return (
    <footer className="bg-forest text-cream pb-24 md:pb-0 border-t border-forest/10 dark:border-white/10 dark:bg-[#07140f]">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-6">
          {/* Brand & Overview Column */}
          <div className="lg:col-span-2 space-y-4">
            <BrandLogo href="/" />
            <p className="max-w-sm text-xs sm:text-sm leading-relaxed text-cream/75">
              India&apos;s leading academy for organic cosmetic chemistry, Ayurvedic herbal extraction, and cold-process soapmaking. Empowering indie brand founders with laboratory-tested formulations and certifications.
            </p>

            <div className="flex items-center gap-2 pt-1 text-xs text-leaf font-bold">
              <ShieldCheck size={16} /> Registered Trademark under The Trademarks Act 1999
            </div>

            <div className="pt-1">
              <a
                href="https://charanorganics.com"
                target="_blank"
                rel="noopener me"
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-cream hover:bg-leaf hover:text-white transition"
              >
                Shop Charan Organics Products <ExternalLink size={12} />
              </a>
            </div>

            {/* Social Channels */}
            <div className="flex gap-2.5 pt-2">
              <a
                href="https://www.youtube.com/@charanorganics"
                target="_blank"
                rel="noopener noreferrer me"
                className="grid size-9 place-items-center rounded-xl bg-white/10 text-white hover:bg-leaf hover:scale-105 transition"
                aria-label="YouTube"
              >
                <Youtube size={17} />
              </a>
              <a
                href="https://www.instagram.com/charanorganics"
                target="_blank"
                rel="noopener noreferrer me"
                className="grid size-9 place-items-center rounded-xl bg-white/10 text-white hover:bg-leaf hover:scale-105 transition"
                aria-label="Instagram"
              >
                <Instagram size={17} />
              </a>
              <a
                href="https://wa.me/918985482084"
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="grid size-9 place-items-center rounded-xl bg-white/10 text-white hover:bg-leaf hover:scale-105 transition"
                aria-label="WhatsApp"
              >
                <MessageCircle size={17} />
              </a>
              <a
                href="mailto:orders@charanorganics.com"
                className="grid size-9 place-items-center rounded-xl bg-white/10 text-white hover:bg-leaf hover:scale-105 transition"
                aria-label="Email"
              >
                <Mail size={17} />
              </a>
            </div>
          </div>

          {/* Accepted Payment Methods Column (between Academy & Programs) */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-leaf flex items-center gap-1.5">
              <CreditCard size={14} /> Payments
            </h3>
            <PaymentMethodLogos compact />
            <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-cream/65">
              <Lock size={10} className="text-emerald-400 shrink-0" /> Cashfree PG &middot; 256-bit SSL
            </p>
            <p className="text-[10px] text-cream/45 leading-relaxed">
              UPI, Visa, Mastercard, RuPay &amp; Maestro (Credit, Debit, Prepaid, Corporate, Elite &amp; Premium), NetBanking &amp; Wallets. Amex &amp; Diners Club not supported.
            </p>
          </div>

          {/* Academic Courses */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-leaf">
              Programs
            </h3>
            <div className="grid gap-2 text-xs sm:text-sm text-cream/75">
              <Link href="/courses" prefetch={false} className="hover:text-white transition">
                All Masterclasses
              </Link>
              <Link href="/free-classes" prefetch={false} className="hover:text-white transition">
                Free YouTube Classes
              </Link>
              <Link href="/instructors" prefetch={false} className="hover:text-white transition">
                Academy Faculty
              </Link>
              <Link href="/testimonials" prefetch={false} className="hover:text-white transition">
                Student Stories
              </Link>
              <Link href="/enroll" prefetch={false} className="hover:text-white transition">
                Single-Page Checkout
              </Link>
              <a
                href="https://charanorganics.com"
                target="_blank"
                rel="noopener me"
                className="hover:text-white transition inline-flex items-center gap-1 text-emerald-300 font-semibold"
              >
                Online Store (Shop) <ExternalLink size={11} />
              </a>
            </div>
          </div>

          {/* Resources & Hub */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-leaf">
              Knowledge Hub
            </h3>
            <div className="grid gap-2 text-xs sm:text-sm text-cream/75">
              <Link href="/blog" prefetch={false} className="hover:text-white transition">
                Formulation Articles
              </Link>
              <Link href="/about" prefetch={false} className="hover:text-white transition">
                About the Academy
              </Link>
              <Link href="/faq" prefetch={false} className="hover:text-white transition">
                Frequently Asked Questions
              </Link>
              <Link href="/community" prefetch={false} rel="nofollow" className="hover:text-white transition">
                Batch Community Chat
              </Link>
              <Link href="/dashboard" prefetch={false} rel="nofollow" className="hover:text-white transition">
                Student Learning Portal
              </Link>
            </div>
          </div>

          {/* Support & Legal */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-leaf">
              Support & Legal
            </h3>
            <div className="grid gap-2 text-xs sm:text-sm text-cream/75">
              <Link href="/contact" prefetch={false} className="hover:text-white transition">
                Contact Desk
              </Link>
              <Link href="/verify" prefetch={false} className="hover:text-white text-emerald-400 font-bold transition flex items-center gap-1.5">
                <ShieldCheck size={14} /> Verify Certificate
              </Link>
              <Link href="/privacy" prefetch={false} className="hover:text-white transition">
                Privacy Policy
              </Link>
              <Link href="/terms" prefetch={false} className="hover:text-white transition">
                Terms & Conditions
              </Link>
              <a
                href="https://wa.me/918985482084"
                target="_blank"
                rel="nofollow noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-leaf font-bold hover:underline"
              >
                <MessageCircle size={15} /> WhatsApp Helpline
              </a>
              <span className="text-[11px] text-cream/50 pt-1">
                orders@charanorganics.com
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Strip */}
        <div className="mt-10 pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-cream/60">
          <p>
            © {new Date().getFullYear()} Charan Organics Academy. All rights reserved.
          </p>
          <a
            href="https://ecantechesolutions.vercel.app/"
            target="_blank"
            rel="nofollow noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cream/70 transition hover:text-white"
          >
            Developed by Ecantech eSolutions <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </footer>
  );
}
