"use client";

import { Building2, Wallet } from "lucide-react";

type LogoItem = {
  id: string;
  label: string;
  title: string;
  svg: React.ReactNode;
};

const PAYMENT_LOGOS: LogoItem[] = [
  {
    id: "upi",
    label: "UPI",
    title: "UPI (GPay, PhonePe, Paytm, BHIM)",
    svg: (
      <svg viewBox="0 0 64 24" className="h-5 w-auto" aria-label="UPI">
        <text
          x="2"
          y="18"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="16"
          fill="#4A4A4A"
          letterSpacing="-0.5"
        >
          UPI
        </text>
        <polygon points="44,4 54,12 44,20 47,12" fill="#097939" />
        <polygon points="39,4 49,12 39,20 42,12" fill="#ED752E" />
      </svg>
    ),
  },
  {
    id: "visa",
    label: "Visa",
    title: "Visa (Credit, Debit, Prepaid, Corporate, Elite & Premium)",
    svg: (
      <svg viewBox="0 0 60 22" className="h-4 w-auto" aria-label="Visa">
        <text
          x="2"
          y="18"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="19"
          fill="#1434CB"
          letterSpacing="-0.5"
        >
          VISA
        </text>
      </svg>
    ),
  },
  {
    id: "mastercard",
    label: "Mastercard",
    title: "Mastercard (Credit, Debit, Prepaid, Corporate, Elite & Premium)",
    svg: (
      <svg viewBox="0 0 42 26" className="h-5 w-auto" aria-label="Mastercard">
        <circle cx="15" cy="13" r="10" fill="#EB001B" />
        <circle cx="27" cy="13" r="10" fill="#F79E1B" fillOpacity="0.92" />
      </svg>
    ),
  },
  {
    id: "rupay",
    label: "RuPay",
    title: "RuPay (Credit, Debit, Prepaid)",
    svg: (
      <svg viewBox="0 0 74 24" className="h-5 w-auto" aria-label="RuPay">
        <text
          x="1"
          y="17"
          fontFamily="Arial, Helvetica, sans-serif"
          fontWeight="900"
          fontStyle="italic"
          fontSize="15"
          fill="#094587"
          letterSpacing="-0.4"
        >
          RuPay
        </text>
        <polygon points="56,5 64,12 56,19 59,12" fill="#097939" />
        <polygon points="52,5 60,12 52,19 55,12" fill="#F37021" />
      </svg>
    ),
  },
  {
    id: "maestro",
    label: "Maestro",
    title: "Maestro (Debit & Prepaid)",
    svg: (
      <svg viewBox="0 0 42 26" className="h-5 w-auto" aria-label="Maestro">
        <circle cx="15" cy="13" r="10" fill="#0099DF" />
        <circle cx="27" cy="13" r="10" fill="#EB001B" fillOpacity="0.88" />
      </svg>
    ),
  },
];

export function PaymentMethodLogos({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {PAYMENT_LOGOS.map((item) => (
        <div
          key={item.id}
          title={item.title}
          className={`inline-flex items-center gap-1.5 rounded-lg bg-white border border-black/10 shadow-xs ${
            compact ? "px-2 py-1 h-7" : "px-2.5 py-1.5 h-8"
          }`}
        >
          {item.svg}
          {!compact && (item.id === "mastercard" || item.id === "maestro") && (
            <span className="text-[10px] font-bold text-neutral-700 leading-none">
              {item.label}
            </span>
          )}
        </div>
      ))}

      <div
        title="NetBanking (All Major Indian Banks)"
        className={`inline-flex items-center gap-1 rounded-lg bg-white border border-black/10 text-neutral-800 shadow-xs ${
          compact ? "px-2 py-1 h-7 text-[10px]" : "px-2.5 py-1.5 h-8 text-[11px]"
        } font-bold`}
      >
        <Building2 size={compact ? 12 : 13} className="text-[#12382a]" />
        <span>NetBanking</span>
      </div>

      <div
        title="Supported Digital Wallets"
        className={`inline-flex items-center gap-1 rounded-lg bg-white border border-black/10 text-neutral-800 shadow-xs ${
          compact ? "px-2 py-1 h-7 text-[10px]" : "px-2.5 py-1.5 h-8 text-[11px]"
        } font-bold`}
      >
        <Wallet size={compact ? 12 : 13} className="text-[#12382a]" />
        <span>Wallets</span>
      </div>
    </div>
  );
}
