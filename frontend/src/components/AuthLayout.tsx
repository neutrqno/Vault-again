import type { ReactNode } from "react";
import { Shield } from "lucide-react";
import { AsciiSharkOcean } from "./AsciiSharkOcean";

interface AuthLayoutProps {
  children: ReactNode;
  apiOnline?: boolean;
}

export function AuthLayout({ children, apiOnline = true }: AuthLayoutProps) {
  return (
    <div className="vault-auth-shell relative min-h-screen w-full overflow-hidden bg-[#061426] text-slate-100">
      {/* Full-Viewport Animated ASCII Underwater Shark Ocean */}
      <AsciiSharkOcean />

      {/* Centered Translucent Authentication Stage */}
      <main className="relative z-10 min-h-screen flex flex-col items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-[420px] space-y-5 auth-fade-in">
          {/* Minimal Floating Brand Lockup */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#0A1F38]/65 backdrop-blur-md border border-sky-400/30 flex items-center justify-center shadow-[0_0_20px_rgba(56,189,248,0.18)] shrink-0">
                <Shield className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              </div>
              <div>
                <span className="block text-base font-bold tracking-tight text-white leading-none">
                  VAULT
                </span>
                <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#38BDF8]/90 mt-1">
                  Intelligent Steganography
                </span>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full backdrop-blur-md px-2.5 py-1 text-[11px] font-medium border ${
                apiOnline
                  ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-300"
                  : "bg-amber-500/10 border-amber-400/25 text-amber-300"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  apiOnline ? "bg-emerald-400" : "bg-amber-400"
                }`}
                aria-hidden="true"
              />
              <span>AES-256-GCM</span>
            </span>
          </div>

          {children}

          {/* Quiet Footer */}
          <div className="flex flex-col items-center gap-2 pt-1 text-center">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0A1F38]/50 backdrop-blur-md border border-sky-300/15 px-3 py-1 text-[11px] font-medium text-sky-200/85">
              <Shield className="w-3 h-3 text-[#38BDF8]" aria-hidden="true" />
              <span>Zero-Knowledge Cryptographic Workspace</span>
            </div>
            <p className="text-[11px] text-slate-400/80">
              VAULT v1.0.0 • Underwater Security Interface
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
