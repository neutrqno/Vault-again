import { useState } from "react";
import { Activity, ShieldCheck } from "lucide-react";
import { fetchDiagnostics, type DiagnosticsResult } from "../api/client";
import { formatBytes } from "../components/ImageDropzone";
import { VaultLogo } from "../components/VaultLogo";

interface SettingsAboutScreenProps {
  apiHealth?: "checking" | "ok" | "offline";
  diagnostics: DiagnosticsResult | null;
  lastRoundTripMs: number | null;
  onDiagnosticsUpdated: (diag: DiagnosticsResult, roundTripMs: number) => void;
}

export function SettingsAboutScreen({
  apiHealth = "checking",
  diagnostics,
  lastRoundTripMs,
  onDiagnosticsUpdated,
}: SettingsAboutScreenProps) {
  const [running, setRunning] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const handleRunDiagnostics = async () => {
    setRunning(true);
    setDiagError(null);
    try {
      const { diagnostics: result, roundTripMs } = await fetchDiagnostics();
      onDiagnosticsUpdated(result, roundTripMs);
    } catch (err) {
      setDiagError(
        err instanceof Error ? err.message : "Could not check engine health."
      );
    } finally {
      setRunning(false);
    }
  };

  const isHealthy = Boolean(diagnostics?.sharpReady && diagnostics?.cryptoReady);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-3">
          <VaultLogo
            subtitle="Visual Adaptive Unseen-data Layering Technology"
            size="lg"
            showMediaScope
          />
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              How It Works &amp; Settings
            </h1>
            <p className="text-sm text-slate-400">
              Simple guide to hiding text and private images, comparing Normal vs LSB views, and checking engine health.
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-medium shrink-0 ${
            isHealthy
              ? "text-emerald-400"
              : apiHealth === "offline"
              ? "text-red-300"
              : "text-slate-300"
          }`}
        >
          {isHealthy
            ? "Protection Engine Ready"
            : apiHealth === "offline"
            ? "Engine Offline"
            : "Checking Engine..."}
        </span>
      </div>

      {diagError && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          {diagError}
        </div>
      )}

      {/* Simple 5-Step Guide */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-4">
        <div className="border-b border-white/10 pb-3">
          <h2 className="text-sm font-semibold text-white">
            Full Working Guide (5 Simple Steps)
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            From picking a photo to unlocking your hidden secret anytime
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3 text-xs">
          {[
            {
              step: "Step 1",
              title: "Analyze Your Image",
              desc: "Upload a lossless PNG, BMP, or TIFF image. Switch between Normal View and LSB View to see the hidden pixel layer.",
            },
            {
              step: "Step 2",
              title: "AI Picks Best Spot",
              desc: "Our AI scans image texture and highlights the best specific area where hidden bits stay completely unnoticeable.",
            },
            {
              step: "Step 3",
              title: "Add Secret & Pass Key",
              desc: "Type text, pass keys, or attach a confidential image. Lock it with your pass key (or generate a strong one).",
            },
            {
              step: "Step 4",
              title: "Save Protected PNG",
              desc: "VAULT seals your data with AES-256 encryption, embeds it inside your photo, and lets you download the lossless PNG.",
            },
            {
              step: "Step 5",
              title: "Reveal & Check History",
              desc: "Upload the PNG in Reveal Secret with your pass key to unlock it. Every protection and key recovery is saved in History.",
            },
          ].map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3.5 space-y-1.5"
            >
              <span className="text-[11px] font-semibold text-blue-400 block">
                {item.step}
              </span>
              <p className="font-semibold text-white">{item.title}</p>
              <p className="text-slate-400 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Supported Formats & Normal vs LSB Explanation */}
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-4">
          <div className="border-b border-white/10 pb-3">
            <h2 className="text-sm font-semibold text-white">
              Image Formats &amp; Why Lossless Matters
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Keeping every pixel bit intact so your secrets always unlock
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-blue-400/35 bg-[#0B0F1A] p-3 space-y-1">
              <span className="font-semibold text-white block">PNG (Best)</span>
              <p className="text-slate-400">
                Preserves every pixel bit cleanly across all devices.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-1">
              <span className="font-semibold text-white block">BMP</span>
              <p className="text-slate-400">
                Uncompressed 24-bit and 32-bit bitmap images.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-1">
              <span className="font-semibold text-white block">TIFF</span>
              <p className="text-slate-400">
                Lossless high-resolution photo and archive files.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 space-y-1 text-xs">
            <p className="font-semibold text-amber-200">
              Tip: Send Protected Images as a File, Not Compressed Photos
            </p>
            <p className="text-amber-200/85 leading-relaxed">
              Messaging apps or JPEG converters shrink photos by rewriting pixel bits, which erases the hidden LSB layer. Always share the downloaded PNG as a document/file.
            </p>
          </div>
        </section>

        {/* 2. Privacy & Engine Health */}
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="border-b border-white/10 pb-3">
              <h2 className="text-sm font-semibold text-white">
                Privacy &amp; System Health
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                How your data and pass keys are handled
              </p>
            </div>

            <dl className="divide-y divide-white/10 text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Encryption</dt>
                <dd className="text-white font-medium text-right">
                  AES-256-GCM + scrypt pass-key lock
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Secrets &amp; Pass Keys</dt>
                <dd className="text-emerald-400 font-medium text-right">
                  Never stored on servers or database
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Max Image Size</dt>
                <dd className="font-mono text-slate-200 text-right tabular-nums">
                  {diagnostics ? formatBytes(diagnostics.maxUploadBytes) : "32 MB"}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Server Engine</dt>
                <dd className={`font-medium text-right ${isHealthy ? "text-emerald-400" : "text-slate-400"}`}>
                  {isHealthy ? "Online & Verified" : "Pending Check"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                {diagnostics
                  ? `Verified (${diagnostics.selfTestMs} ms self-test · ${lastRoundTripMs ?? "—"} ms response)`
                  : "Click to run health check"}
              </span>
            </div>
            <button
              id="run-diag-btn"
              type="button"
              disabled={running}
              onClick={handleRunDiagnostics}
              className="rounded-xl px-3.5 py-2 bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? "Checking..." : "Check System Health"}</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
