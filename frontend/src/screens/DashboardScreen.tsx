import { ArrowRight, History, Lock, ScanSearch, ShieldCheck, Unlock } from "lucide-react";
import { VaultLogoMark } from "../components/VaultLogo";
import type {
  AggregateStats,
  DiagnosticsResult,
  OperationRecord,
} from "../api/client";
import {
  formatRelativeActivityTime,
  getHumanOpLabel,
  getHumanOpSummary,
} from "../utils/formatHuman";

export type ScreenId =
  | "dashboard"
  | "history"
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

export function DashboardScreen({
  apiHealth,
  operations,
  stats,
  onNavigate,
}: DashboardScreenProps) {
  const recentFive = operations.slice(0, 5);
  const lastActivityLabel = formatRelativeActivityTime(operations[0]?.timestamp);

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#111827] border border-[#3B82F6]/30 flex items-center justify-center shrink-0 mt-0.5">
            <VaultLogoMark className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Welcome to VAULT
            </h1>
            <p className="text-sm text-slate-400">
              Hide confidential details, pass keys, or private images inside everyday photos with AI-guided placement.
            </p>
          </div>
        </div>

        <span
          className={`text-xs font-medium shrink-0 ${
            apiHealth === "ok"
              ? "text-emerald-400"
              : apiHealth === "checking"
              ? "text-slate-400"
              : "text-red-300"
          }`}
        >
          {apiHealth === "ok"
            ? "Protection Engine Ready · AES-256"
            : apiHealth === "checking"
            ? "Checking engine..."
            : "Engine Offline"}
        </span>
      </div>

      {/* 3-Card Summary Row matching History reference */}
      <section className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Images Protected
            </span>
            <div className="text-3xl sm:text-4xl font-mono font-bold text-[#CEFF00] tabular-nums leading-none">
              {stats.embedCount}
            </div>
            <p className="text-xs text-slate-400">Saved images with hidden secrets</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Keys &amp; Secrets Found
            </span>
            <div className="text-3xl sm:text-4xl font-mono font-bold text-white tabular-nums leading-none">
              {stats.extractCount}
            </div>
            <p className="text-xs text-slate-400">Times secrets were unlocked</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              Last Activity
            </span>
            <div className="text-2xl sm:text-3xl font-mono font-bold text-white tabular-nums leading-tight">
              {lastActivityLabel}
            </div>
            <p className="text-xs text-slate-400">Synced with your account</p>
          </div>
        </div>
      </section>

      {/* Simple 3 Actions */}
      <section className="space-y-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
          What would you like to do?
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onNavigate("image-analysis")}
            className="text-left rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-600/15 via-[#111827] to-[#111827] hover:border-blue-400/50 p-5 transition-all flex items-center justify-between gap-4 cursor-pointer group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold">
                <ScanSearch className="w-4 h-4" aria-hidden="true" />
                <span>Step 1</span>
              </div>
              <span className="text-base font-semibold text-white block">
                Check Image &amp; Find Best Spot
              </span>
              <span className="text-xs text-slate-400 block leading-relaxed">
                Compare Normal vs LSB view and let AI recommend the safest place to hide data.
              </span>
            </div>
            <ArrowRight
              className="w-4 h-4 text-blue-400 group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate("hide-secret")}
            className="text-left rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-600/10 via-[#111827] to-[#111827] hover:border-emerald-400/50 p-5 transition-all flex items-center justify-between gap-4 cursor-pointer group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Step 2</span>
              </div>
              <span className="text-base font-semibold text-white block">
                Hide a Secret or Image
              </span>
              <span className="text-xs text-slate-400 block leading-relaxed">
                Lock text, pass keys, or a confidential image inside a PNG with a pass key.
              </span>
            </div>
            <ArrowRight
              className="w-4 h-4 text-emerald-400 group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => onNavigate("reveal-secret")}
            className="text-left rounded-2xl border border-violet-500/30 bg-gradient-to-br from-violet-600/15 via-[#111827] to-[#111827] hover:border-violet-400/50 p-5 transition-all flex items-center justify-between gap-4 cursor-pointer group"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-violet-400 text-xs font-semibold">
                <Unlock className="w-4 h-4" aria-hidden="true" />
                <span>Step 3</span>
              </div>
              <span className="text-base font-semibold text-white block">
                Reveal Hidden Secret
              </span>
              <span className="text-xs text-slate-400 block leading-relaxed">
                Upload a protected image, enter your pass key, and recover your hidden data.
              </span>
            </div>
            <ArrowRight
              className="w-4 h-4 text-violet-400 group-hover:translate-x-0.5 transition-transform shrink-0"
              aria-hidden="true"
            />
          </button>
        </div>
      </section>

      {/* Simple Recent Activity Preview + Link to Full History */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-200">
              Recent Operations
            </h2>
          </div>

          <button
            type="button"
            onClick={() => onNavigate("history")}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5" aria-hidden="true" />
            <span>View Full History</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {recentFive.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-3">
            <p className="text-sm text-slate-400">
              No activity yet. Start by checking an image or hiding a secret.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {recentFive.map((op) => {
              const dotColor =
                op.type === "Extract"
                  ? "bg-emerald-400"
                  : op.type === "Embed"
                  ? "bg-[#CEFF00]"
                  : "bg-sky-400";

              return (
                <div
                  key={op.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`}
                      aria-hidden="true"
                    />
                    <span className="text-sm font-semibold text-white whitespace-nowrap shrink-0">
                      {getHumanOpLabel(op.type)}
                    </span>
                    <span className="text-xs font-mono text-slate-400 truncate">
                      // {getHumanOpSummary(op)}
                    </span>
                  </div>
                  <span className="text-xs font-mono text-slate-400 tabular-nums pl-5 sm:pl-0 shrink-0">
                    {formatRelativeActivityTime(op.timestamp)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Simple Reassurance Strip */}
      <div className="rounded-2xl border border-white/10 bg-[#111827] px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
        <div className="flex items-center gap-2 text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>
            Everything is locked with AES-256 encryption before being hidden. Your pass keys and secret messages are never saved on our servers.
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate("settings-about")}
          className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap cursor-pointer"
        >
          How it works
        </button>
      </div>
    </div>
  );
}
