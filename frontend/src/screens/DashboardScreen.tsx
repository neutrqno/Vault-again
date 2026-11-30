import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Image as ImageIcon,
  Lock,
  ScanSearch,
  ShieldCheck,
  Unlock,
} from "lucide-react";
import type {
  AggregateStats,
  DiagnosticsResult,
  OperationRecord,
} from "../api/client";
import { formatBytes } from "../components/ImageDropzone";

export type ScreenId =
  | "dashboard"
  | "image-analysis"
  | "smart-region-selection"
  | "hide-secret"
  | "reveal-secret"
  | "settings-about";

interface DashboardScreenProps {
  apiHealth: "checking" | "ok" | "offline";
  diagnostics: DiagnosticsResult | null;
  operations: OperationRecord[];
  stats: AggregateStats;
  onNavigate: (screen: ScreenId) => void;
  onClearHistory: () => void;
}

type OpFilter = "All" | "Embed" | "Extract" | "Analyze";

export function DashboardScreen({
  apiHealth,
  diagnostics,
  operations,
  stats,
  onNavigate,
  onClearHistory,
}: DashboardScreenProps) {
  const [filter, setFilter] = useState<OpFilter>("All");

  const filteredOps =
    filter === "All"
      ? operations
      : operations.filter((op) => op.type === filter);

  const suitabilityPoints = operations
    .filter((op) => op.suitabilityScore !== null)
    .slice(0, 8)
    .reverse()
    .map((op) => op.suitabilityScore as number);

  const sparklinePath = (() => {
    if (suitabilityPoints.length < 2) {
      return "M 0,16 L 18,14 L 36,11 L 54,8 L 72,4";
    }
    const stepX = 72 / Math.max(1, suitabilityPoints.length - 1);
    return suitabilityPoints
      .map((score, i) => {
        const x = (i * stepX).toFixed(1);
        const y = (20 - (Math.max(0, Math.min(100, score)) / 100) * 16).toFixed(1);
        return `${i === 0 ? "M" : "L"} ${x},${y}`;
      })
      .join(" ");
  })();

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <p className="eyebrow text-blue-400">01 / Operations Center</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Dashboard
          </h1>
          <p className="text-sm text-slate-400">
            Intelligent Image Steganography &amp; Cryptographic Operations
          </p>
        </div>

        <div
          className={`inline-flex items-center gap-2 shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
            apiHealth === "ok"
              ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
              : apiHealth === "checking"
              ? "bg-[#111827] border-white/10 text-slate-300"
              : "bg-red-500/10 border-red-500/30 text-red-300"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              apiHealth === "ok"
                ? "bg-emerald-400"
                : apiHealth === "checking"
                ? "bg-slate-400"
                : "bg-red-400"
            }`}
            aria-hidden="true"
          />
          <span>
            {apiHealth === "ok"
              ? "System Online · AES-256-GCM"
              : apiHealth === "checking"
              ? "System Checking..."
              : "System Offline"}
          </span>
        </div>
      </div>

      {/* Cryptographic Pipeline & Capabilities */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="eyebrow text-slate-400">
            Cryptographic Pipeline &amp; Capabilities
          </h2>
          <span className="text-xs font-medium text-slate-400">3 Active Modules</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Stage 01 */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-slate-400">Stage 01</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-blue-500/15 border border-blue-400/25 text-blue-300 tabular-nums">
                  {stats.averageSuitability !== null
                    ? `${stats.averageSuitability}%`
                    : "Ready"}
                </span>
              </div>
              <h3 className="text-base font-semibold text-white">
                Adaptive Texture Analysis
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Evaluates local pixel variance and edge complexity using upper 7-bit
                luminance gradients to isolate high-entropy regions and minimize
                statistical detectability.
              </p>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
              <div>
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Avg. Suitability
                </span>
                <span className="text-sm font-mono font-semibold text-white tabular-nums">
                  {stats.averageSuitability !== null
                    ? `${stats.averageSuitability} / 100`
                    : "—"}
                </span>
              </div>
              <svg
                viewBox="0 0 72 22"
                className="w-16 h-6 shrink-0"
                aria-hidden="true"
              >
                <path
                  d={sparklinePath}
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </div>

          {/* Stage 02 */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-slate-400">Stage 02</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-violet-500/15 border border-violet-400/25 text-violet-300">
                  256-bit
                </span>
              </div>
              <h3 className="text-base font-semibold text-white">
                Authenticated Encryption
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Payloads are sealed with AES-256-GCM and{" "}
                {diagnostics?.kdf ?? "scrypt (N=16384, r=8, p=1)"} key derivation,
                guaranteeing confidentiality and tamper-evident integrity.
              </p>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
              <div>
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Cipher Suite
                </span>
                <span className="text-sm font-mono font-semibold text-white">
                  AES-256-GCM
                </span>
              </div>
              <span className="w-8 h-8 rounded-xl border border-blue-400/25 bg-blue-500/10 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-blue-400" aria-hidden="true" />
              </span>
            </div>
          </div>

          {/* Stage 03 */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 flex flex-col justify-between gap-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-slate-400">Stage 03</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
                  Lossless PNG
                </span>
              </div>
              <h3 className="text-base font-semibold text-white">
                Lossless LSB Embedding
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Distributes encrypted bitstreams across least-significant RGB bit
                planes in lossless PNG/BMP/TIFF carriers with negligible visual
                drift.
              </p>
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
              <div>
                <span className="eyebrow text-[10px] text-slate-400 block">
                  Mean PSNR
                </span>
                <span className="text-sm font-mono font-semibold text-emerald-400 tabular-nums">
                  {stats.meanPsnrDb !== null ? `${stats.meanPsnrDb} dB` : "—"}
                </span>
              </div>
              <span className="w-8 h-8 rounded-xl border border-emerald-500/25 bg-emerald-500/10 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="eyebrow text-slate-400">Quick Actions</h2>
          <span className="text-xs font-medium text-slate-400">
            Direct Workspace Launch
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigate("hide-secret")}
            className="text-left rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-600/15 via-[#111827] to-[#111827] hover:border-blue-400/50 p-4 transition-all flex items-center justify-between gap-4 cursor-pointer group"
          >
            <div className="space-y-1">
              <span className="eyebrow text-[10px] text-blue-400 block">Action 01</span>
              <span className="text-sm font-semibold text-white block">
                Hide Secret
              </span>
              <span className="text-xs text-slate-400 block leading-relaxed">
                Encrypt and embed confidential payloads into lossless cover images.
              </span>
            </div>
            <ArrowRight
              className="w-4 h-4 text-blue-400 group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate("reveal-secret")}
            className="text-left rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-600/15 via-[#111827] to-[#111827] hover:border-violet-400/50 p-4 transition-all flex items-center justify-between gap-4 cursor-pointer group"
          >
            <div className="space-y-1">
              <span className="eyebrow text-[10px] text-violet-400 block">
                Action 02
              </span>
              <span className="text-sm font-semibold text-white block">
                Reveal Secret
              </span>
              <span className="text-xs text-slate-400 block leading-relaxed">
                Extract, verify, and decrypt hidden payloads using your passphrase.
              </span>
            </div>
            <ArrowRight
              className="w-4 h-4 text-violet-400 group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate("image-analysis")}
            className="text-left rounded-2xl border border-white/10 bg-[#111827] hover:border-blue-400/40 hover:bg-white/[0.03] p-4 transition-all flex items-center justify-between gap-4 cursor-pointer group"
          >
            <div className="space-y-1">
              <span className="eyebrow text-[10px] text-slate-400 block">
                Action 03
              </span>
              <span className="text-sm font-semibold text-white block">
                Analyze Image
              </span>
              <span className="text-xs text-slate-400 block leading-relaxed">
                Inspect bit-plane entropy, capacity limits, and optimal embedding regions.
              </span>
            </div>
            <ArrowRight
              className="w-4 h-4 text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      {/* Recent Operations Table */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] overflow-hidden shadow-lg shadow-black/25">
        <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="eyebrow text-slate-200">Recent Operations</h2>
            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-mono font-semibold bg-blue-500/15 border border-blue-400/25 text-blue-300 tabular-nums">
              {filteredOps.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-white/10 bg-[#0B0F1A] p-1">
              {(["All", "Embed", "Extract", "Analyze"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab
                      ? "bg-[#3B82F6] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {operations.length > 0 && (
              <button
                type="button"
                onClick={onClearHistory}
                className="rounded-xl px-3 py-1.5 text-xs font-medium border border-white/10 bg-[#0B0F1A] text-slate-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-[#0B0F1A]/70 text-slate-400">
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold">
                  Container File
                </th>
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold">
                  Operation
                </th>
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold">
                  Region Mode
                </th>
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold text-right">
                  Payload Size
                </th>
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold text-right">
                  Metric
                </th>
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold text-right">
                  Timestamp
                </th>
                <th className="py-3 px-4 eyebrow text-[10px] font-semibold text-right">
                  Status
                </th>
              </tr>
            </thead>
            <tbody id="ops-tbody" className="divide-y divide-white/10 text-xs">
              {filteredOps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center text-slate-400">
                    {operations.length === 0
                      ? "No backend operations recorded yet. Analyze an image, hide a secret, or reveal a payload to populate real telemetry."
                      : `No ${filter} operations found.`}
                  </td>
                </tr>
              ) : (
                filteredOps.map((op) => (
                  <tr
                    key={op.id}
                    className="hover:bg-white/[0.03] transition-colors font-mono tabular-nums"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-lg border border-white/10 bg-[#0B0F1A] flex items-center justify-center shrink-0">
                          <ImageIcon
                            className="w-4 h-4 text-slate-400"
                            aria-hidden="true"
                          />
                        </span>
                        <div className="min-w-0">
                          <span className="font-sans font-medium text-white block max-w-[200px] truncate">
                            {op.filename}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {op.dimensions}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 font-sans font-medium ${
                          op.type === "Embed"
                            ? "text-blue-400"
                            : op.type === "Extract"
                            ? "text-violet-400"
                            : "text-slate-200"
                        }`}
                      >
                        {op.type === "Embed" ? (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : op.type === "Extract" ? (
                          <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ScanSearch className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{op.type}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-300 uppercase">{op.mode}</td>
                    <td className="py-3 px-4 text-right text-slate-200">
                      {op.payloadBytes !== null
                        ? formatBytes(op.payloadBytes)
                        : "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-blue-300">
                      {op.psnrDb !== null
                        ? `${op.psnrDb} dB`
                        : op.suitabilityScore !== null
                        ? `${op.suitabilityScore}/100`
                        : "—"}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-400 whitespace-nowrap">
                      {new Date(op.timestamp).toISOString().replace("T", " ").slice(0, 19)}{" "}
                      UTC
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-sans font-semibold ${
                          op.status === "Success"
                            ? op.type === "Analyze"
                              ? "bg-blue-500/15 border border-blue-400/25 text-blue-300"
                              : "bg-emerald-500/15 border border-emerald-500/25 text-emerald-400"
                            : "bg-red-500/15 border border-red-500/30 text-red-300"
                        }`}
                      >
                        {op.status === "Success"
                          ? op.type === "Analyze"
                            ? "Completed"
                            : "Verified"
                          : "Error"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Engine Footer */}
        <div className="px-4 py-3 border-t border-white/10 bg-[#0B0F1A]/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <div className="flex items-center gap-2.5 font-mono">
            <span
              className={apiHealth === "ok" ? "text-emerald-400" : "text-red-400"}
            >
              {apiHealth === "ok"
                ? "BACKEND ONLINE"
                : apiHealth === "checking"
                ? "PROBING ENGINE"
                : "BACKEND OFFLINE"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{diagnostics?.runtime ?? "Node.js + Sharp + Crypto"}</span>
          </div>
          <span className="font-mono">
            {diagnostics?.cipher ?? "AES-256-GCM"} /{" "}
            {diagnostics?.kdf ?? "scrypt (N=16384, r=8, p=1)"} · Max{" "}
            {diagnostics ? formatBytes(diagnostics.maxUploadBytes) : "64 MB"}
          </span>
        </div>
      </section>
    </div>
  );
}
