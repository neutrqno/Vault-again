import { useId } from "react";
import { FileText, Image as ImageIcon } from "lucide-react";

interface VaultLogoMarkProps {
  className?: string;
}

/**
 * Custom VAULT emblem modeled after the reference V + keyhole + dissolving pixel mark.
 * Represents pixel-level image & text steganography only (no audio/video).
 */
export function VaultLogoMark({ className = "w-9 h-9" }: VaultLogoMarkProps) {
  const uid = useId().replace(/:/g, "");
  const leftGradId = `vault-left-${uid}`;
  const rightGradId = `vault-right-${uid}`;
  const shieldGradId = `vault-shield-${uid}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient
          id={leftGradId}
          x1="10"
          y1="10"
          x2="32"
          y2="56"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#F1F7FF" />
          <stop offset="55%" stopColor="#B9D4F8" />
          <stop offset="100%" stopColor="#4E83D8" />
        </linearGradient>
        <linearGradient
          id={rightGradId}
          x1="32"
          y1="56"
          x2="46"
          y2="16"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#60A5FA" />
        </linearGradient>
        <linearGradient
          id={shieldGradId}
          x1="25"
          y1="15"
          x2="39"
          y2="35"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#B9D6FA" />
        </linearGradient>
      </defs>

      {/* Left solid metallic wing */}
      <path d="M9 11 L23.5 11 L32 39 L32 57 Z" fill={`url(#${leftGradId})`} />

      {/* Right steganography wing transitioning into pixels */}
      <path d="M32 57 L32 39 L38.5 19 L44.5 19 L39 40 Z" fill={`url(#${rightGradId})`} />

      {/* Pixel matrix dissolving upward-right */}
      <rect x="38.5" y="29" width="4.4" height="4.4" rx="0.7" fill="#3B82F6" />
      <rect x="43.8" y="25.5" width="4.4" height="4.4" rx="0.7" fill="#60A5FA" />
      <rect x="40.5" y="22.5" width="3.8" height="3.8" rx="0.6" fill="#2563EB" />
      <rect x="45.8" y="19.5" width="4.4" height="4.4" rx="0.7" fill="#60A5FA" />
      <rect x="42" y="15.5" width="3.8" height="3.8" rx="0.6" fill="#93C5FD" />
      <rect x="47" y="13.5" width="4.4" height="4.4" rx="0.7" fill="#3B82F6" />
      <rect x="52" y="15.2" width="3.6" height="3.6" rx="0.6" fill="#60A5FA" />
      <rect x="44" y="9.5" width="3.6" height="3.6" rx="0.6" fill="#60A5FA" />
      <rect x="49.5" y="8.2" width="4.2" height="4.2" rx="0.7" fill="#93C5FD" />
      <rect x="54.5" y="10" width="3.2" height="3.2" rx="0.6" fill="#3B82F6" />
      <rect x="47.2" y="4.5" width="3" height="3" rx="0.5" fill="#3B82F6" />
      <rect x="53" y="5" width="2.8" height="2.8" rx="0.5" fill="#93C5FD" />

      {/* Center keyhole lock shield */}
      <path
        d="M32 14.5 C36.5 14.5 39.2 17.6 39.2 21.8 C39.2 27.6 36.2 32.5 32 35.5 C27.8 32.5 24.8 27.6 24.8 21.8 C24.8 17.6 27.5 14.5 32 14.5 Z"
        fill={`url(#${shieldGradId})`}
      />
      <circle cx="32" cy="22.4" r="2.5" fill="#0B0F1A" />
      <path d="M30.8 24 L33.2 24 L34 30 L30 30 Z" fill="#0B0F1A" />
    </svg>
  );
}

interface VaultLogoProps {
  subtitle?: string;
  fullForm?: string;
  size?: "sm" | "md" | "lg";
  showMediaScope?: boolean;
  className?: string;
}

export function VaultLogo({
  subtitle = "INTELLIGENT STEGANOGRAPHY",
  fullForm,
  size = "md",
  showMediaScope = false,
  className = "",
}: VaultLogoProps) {
  const boxSize =
    size === "lg"
      ? "w-12 h-12 rounded-2xl"
      : size === "sm"
      ? "w-8 h-8 rounded-lg"
      : "w-10 h-10 rounded-xl";
  const markSize =
    size === "lg" ? "w-8 h-8" : size === "sm" ? "w-5 h-5" : "w-7 h-7";
  const titleClass =
    size === "lg"
      ? "text-xl font-bold tracking-[0.06em]"
      : size === "sm"
      ? "text-sm font-bold tracking-[0.04em]"
      : "text-base font-bold tracking-[0.05em]";

  return (
    <div className={`inline-flex ${fullForm ? "items-start" : "items-center"} gap-3 ${className}`}>
      <div
        className={`${boxSize} bg-[#0B0F1A]/90 border border-[#3B82F6]/30 flex items-center justify-center shrink-0 shadow-sm ${fullForm ? "mt-0.5" : ""}`}
      >
        <VaultLogoMark className={markSize} />
      </div>

      <div className="min-w-0">
        <span className={`block text-white leading-none ${titleClass}`}>
          VAULT
        </span>
        {fullForm && (
          <span className="block text-[11px] font-medium tracking-[0.02em] text-slate-300 mt-1.5 leading-snug">
            {fullForm}
          </span>
        )}
        {subtitle && (
          <span className="block text-[10px] font-medium uppercase tracking-[0.16em] text-[#60A5FA] mt-1 leading-snug">
            {subtitle}
          </span>
        )}
        {showMediaScope && (
          <div className="mt-1.5 flex items-center gap-2.5 text-[10px] font-medium text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ImageIcon className="w-3 h-3 text-[#60A5FA]" aria-hidden="true" />
              <span>Images</span>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              |
            </span>
            <span className="inline-flex items-center gap-1">
              <FileText className="w-3 h-3 text-[#60A5FA]" aria-hidden="true" />
              <span>Text</span>
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
