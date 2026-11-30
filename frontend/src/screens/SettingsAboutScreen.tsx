import { useState } from "react";
import { Activity, ShieldCheck } from "lucide-react";
import { fetchDiagnostics, type DiagnosticsResult } from "../api/client";
import { formatBytes } from "../components/ImageDropzone";

interface SettingsAboutScreenProps {
  diagnostics: DiagnosticsResult | null;
  lastRoundTripMs: number | null;
  onDiagnosticsUpdated: (diag: DiagnosticsResult, roundTripMs: number) => void;
}

export function SettingsAboutScreen({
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
        err instanceof Error ? err.message : "Diagnostics probe failed."
      );
    } finally {
      setRunning(false);
    }
  };

  const isHealthy = Boolean(diagnostics?.sharpReady && diagnostics?.cryptoReady);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <p className="eyebrow text-blue-400">System Documentation / V1.0.0</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Settings / About
          </h1>
          <p className="text-sm text-slate-400">
            Application architecture, cryptographic specifications, and supported formats
          </p>
        </div>

        <div
          className={`rounded-full border px-4 py-2 flex items-center gap-2 text-xs font-medium shrink-0 ${
            isHealthy
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
              : "bg-[#111827] border-white/10 text-slate-300"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isHealthy ? "bg-emerald-400" : "bg-slate-400"
            }`}
            aria-hidden="true"
          />
          <span>{isHealthy ? "Engine Active" : "Probing Engine"}</span>
        </div>
      </div>

      {diagError && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200"
        >
          {diagError}
        </div>
      )}

      {/* 2x2 Architecture & Specification Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Application Information */}
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Application Information
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Core runtime and build telemetry
                </p>
              </div>
              <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-blue-500/15 border border-blue-400/25 text-blue-300">
                Production
              </span>
            </div>

            <dl className="divide-y divide-white/10 text-xs">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Platform</dt>
                <dd className="text-white font-medium text-right">
                  VAULT — Intelligent Image Steganography
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Version</dt>
                <dd className="font-mono text-slate-200 text-right">v1.0.0</dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Execution Environment</dt>
                <dd className="font-mono text-slate-200 text-right">
                  {diagnostics?.runtime ?? "Node.js"} + Sharp + Crypto
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Max Upload / Resolution</dt>
                <dd className="font-mono text-slate-200 text-right tabular-nums">
                  {diagnostics ? formatBytes(diagnostics.maxUploadBytes) : "64 MB"} ·{" "}
                  {diagnostics ? diagnostics.maxPixels.toLocaleString() : "16,777,216"} px
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-slate-400">Engine Status</dt>
                <dd className="font-mono text-right flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isHealthy ? "bg-emerald-400" : "bg-slate-400"
                    }`}
                    aria-hidden="true"
                  />
                  <span className={isHealthy ? "text-emerald-400" : "text-slate-400"}>
                    {isHealthy ? "Operational" : "Pending Probe"}
                  </span>
                </dd>
              </div>
            </dl>
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-mono text-slate-400 tabular-nums">
              {diagnostics
                ? `Last check: Nominal (${diagnostics.selfTestMs} ms self-test · ${
                    lastRoundTripMs ?? "—"
                  } ms RTT)`
                : "Last check: Pending"}
            </span>
            <button
              id="run-diag-btn"
              type="button"
              disabled={running}
              onClick={handleRunDiagnostics}
              className="rounded-xl px-3.5 py-2 bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold transition-colors flex items-center gap-1.5 shadow-sm shadow-blue-600/20 cursor-pointer"
            >
              <Activity className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{running ? "Running..." : "Run Diagnostics"}</span>
            </button>
          </div>
        </section>

        {/* 2. Security Information */}
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Security Information
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Cryptographic primitives &amp; privacy guarantees
                </p>
              </div>
              <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
                Authenticated
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3.5 space-y-1">
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Authenticated Encryption
                </span>
                <p className="text-xs font-mono font-semibold text-white">
                  AES-256-GCM
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  256-bit key, 96-bit CSPRNG IV, and 128-bit GCM integrity tag.
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3.5 space-y-1">
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Key Derivation
                </span>
                <p className="text-xs font-mono font-semibold text-blue-400">
                  {diagnostics?.kdf ?? "scrypt (N=16384, r=8, p=1)"}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Memory-hard KDF with unique per-payload 128-bit random salt.
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3.5 space-y-1">
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Processing Model
                </span>
                <p className="text-xs font-mono font-semibold text-white">
                  In-Memory Express Pipeline
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Uploaded carriers and passphrases stay in volatile memory only.
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3.5 space-y-1">
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Data Retention
                </span>
                <p className="text-xs font-mono font-semibold text-white">
                  No Disk Persistence
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Images and secrets are discarded immediately after each request.
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span>Tamper-evident payload verification enforced</span>
            </div>
            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
              Verified
            </span>
          </div>
        </section>

        {/* 3. Supported Image Formats */}
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Supported Image Formats
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Lossless containers required for bit-exact recovery
              </p>
            </div>
            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
              Lossless Only
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border border-blue-400/35 bg-[#0B0F1A] p-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-semibold text-white">
                  PNG
                </span>
                <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-blue-500/15 text-blue-300">
                  Recommended
                </span>
              </div>
              <p className="text-xs text-slate-400">
                PNG-24 &amp; PNG-32 lossless RGB/RGBA channels.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-semibold text-white">
                  BMP
                </span>
                <span className="text-[10px] font-medium text-slate-400">
                  Supported
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Uncompressed 24-bit &amp; 32-bit bitmap pixel arrays.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-semibold text-white">
                  TIFF
                </span>
                <span className="text-[10px] font-medium text-slate-400">
                  Supported
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Uncompressed or LZW lossless raster frames.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 space-y-1">
            <p className="text-xs font-semibold text-red-200">
              Why Lossy JPEG is Excluded
            </p>
            <p className="text-xs text-red-200/85 leading-relaxed">
              JPEG compression applies Discrete Cosine Transform (DCT) quantization
              and chroma subsampling, which permanently alters least-significant
              bits (LSBs) and corrupts encrypted payloads.
            </p>
          </div>
        </section>

        {/* 4. Project Details */}
        <section className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Project Details
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                3-Stage Deterministic Steganography Architecture
              </p>
            </div>
            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-violet-500/15 border border-violet-400/25 text-violet-300">
              Architecture
            </span>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-2">
            <span className="eyebrow text-[10px] text-slate-400 block">
              Processing Pipeline — 3-Stage Deterministic Flow
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              <span className="rounded-lg px-2.5 py-1 bg-[#111827] border border-white/10 text-slate-200">
                1. Spatial Texture Analyzer
              </span>
              <span className="text-blue-400" aria-hidden="true">
                →
              </span>
              <span className="rounded-lg px-2.5 py-1 bg-[#111827] border border-white/10 text-slate-200">
                2. Adaptive LSB Embedder
              </span>
              <span className="text-blue-400" aria-hidden="true">
                →
              </span>
              <span className="rounded-lg px-2.5 py-1 bg-blue-500/15 border border-blue-400/30 text-blue-300">
                3. Cryptographic Module
              </span>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B0F1A] p-3">
              <span className="font-mono font-semibold text-blue-400 shrink-0">
                01
              </span>
              <div>
                <p className="font-semibold text-white">
                  Spatial Texture Analyzer
                </p>
                <p className="text-slate-400 mt-0.5">
                  Computes upper-7-bit luminance gradients and local variance across
                  an 8×6 matrix to isolate high-complexity regions.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B0F1A] p-3">
              <span className="font-mono font-semibold text-violet-400 shrink-0">
                02
              </span>
              <div>
                <p className="font-semibold text-white">
                  Adaptive LSB Embedder
                </p>
                <p className="text-slate-400 mt-0.5">
                  Allocates payload bits into selected high-entropy regions to
                  minimize visual and statistical distortion.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#0B0F1A] p-3">
              <span className="font-mono font-semibold text-emerald-400 shrink-0">
                03
              </span>
              <div>
                <p className="font-semibold text-white">Cryptographic Module</p>
                <p className="text-slate-400 mt-0.5">
                  Enforces AES-256-GCM authenticated encryption with scrypt key
                  derivation prior to bit-level embedding.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
