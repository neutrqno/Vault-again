import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Search, Trash2 } from "lucide-react";
import type { AggregateStats, OperationRecord } from "../api/client";
import { formatBytes } from "../components/ImageDropzone";
import {
  formatRelativeActivityTime,
  getHumanOpLabel,
  getHumanOpModeLabel,
  getHumanOpSummary,
} from "../utils/formatHuman";

interface HistoryScreenProps {
  operations: OperationRecord[];
  stats: AggregateStats;
  onClearHistory: () => void;
  onQuickAction: (screen: "hide-secret" | "reveal-secret" | "image-analysis") => void;
}

type HistoryFilter = "All" | "Extract" | "Embed" | "Analyze";

export function HistoryScreen({
  operations,
  stats,
  onClearHistory,
  onQuickAction,
}: HistoryScreenProps) {
  const [filter, setFilter] = useState<HistoryFilter>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const lastActivityLabel = useMemo(
    () => formatRelativeActivityTime(operations[0]?.timestamp),
    [operations]
  );

  const filteredOps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return operations.filter((op) => {
      if (filter !== "All" && op.type !== filter) return false;
      if (!q) return true;
      return (
        op.filename.toLowerCase().includes(q) ||
        op.mode.toLowerCase().includes(q) ||
        getHumanOpLabel(op.type).toLowerCase().includes(q) ||
        (op.sha256 ?? "").toLowerCase().includes(q)
      );
    });
  }, [operations, filter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Activity History
          </h1>
          <p className="text-sm text-slate-400">
            Saved record of protected images, times keys or secrets were found, and image checks synced to your account.
          </p>
        </div>

        {operations.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="rounded-xl px-4 py-2 bg-[#111827] border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {/* 3-Card Summary Row matching user reference */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Images Protected
          </span>
          <div className="text-3xl sm:text-4xl font-mono font-bold text-[#CEFF00] tabular-nums leading-none">
            {stats.embedCount}
          </div>
          <p className="text-xs text-slate-400">
            Images locked with hidden secrets
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Keys &amp; Secrets Found
          </span>
          <div className="text-3xl sm:text-4xl font-mono font-bold text-white tabular-nums leading-none">
            {stats.extractCount}
          </div>
          <p className="text-xs text-slate-400">
            Number of times secrets were unlocked
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
          <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Last Activity
          </span>
          <div className="text-2xl sm:text-3xl font-mono font-bold text-white tabular-nums leading-tight">
            {lastActivityLabel}
          </div>
          <p className="text-xs text-slate-400">
            {stats.totalOperations} total saved {stats.totalOperations === 1 ? "entry" : "entries"}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-[#111827] p-1">
          {(
            [
              { id: "All", label: `All (${operations.length})` },
              { id: "Extract", label: `Secrets Found (${stats.extractCount})` },
              { id: "Embed", label: `Protected (${stats.embedCount})` },
              { id: "Analyze", label: `Checked (${stats.analyzeCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filter === tab.id
                  ? "bg-[#3B82F6] text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by file name or mode..."
            aria-label="Filter history"
            className="auth-input w-full rounded-xl bg-[#111827] border border-white/10 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Recent Operations Feed matching screenshot layout + expandable full details */}
      <section className="rounded-2xl border border-white/10 bg-[#111827] overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-200">
            Recent Operations
          </h2>
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            Showing {filteredOps.length} of {operations.length}
          </span>
        </div>

        {filteredOps.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-4">
            <p className="text-sm text-slate-300">
              {operations.length === 0
                ? "No saved activity yet. Check an image, hide a secret, or unlock a pass key to start building your history."
                : "No history entries match your current filter."}
            </p>
            {operations.length === 0 && (
              <div className="flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onQuickAction("image-analysis")}
                  className="rounded-xl px-4 py-2 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Analyze an Image
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAction("hide-secret")}
                  className="rounded-xl px-4 py-2 bg-[#0B0F1A] border border-white/10 text-slate-200 hover:bg-white/5 text-xs font-medium cursor-pointer"
                >
                  Hide a Secret
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-white/10">
            {filteredOps.map((op) => {
              const isExpanded = expandedId === op.id;
              const dotColor =
                op.type === "Extract"
                  ? "bg-emerald-400"
                  : op.type === "Embed"
                  ? "bg-[#CEFF00]"
                  : "bg-sky-400";

              return (
                <div key={op.id} className="transition-colors hover:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : op.id)}
                    className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left cursor-pointer"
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
                        // {getHumanOpSummary(op)} · {op.filename}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 pl-5 sm:pl-0 shrink-0">
                      <span className="text-xs font-mono text-slate-400 tabular-nums whitespace-nowrap">
                        {formatRelativeActivityTime(op.timestamp)}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-5 pb-4 pt-1">
                      <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono tabular-nums">
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            File Name
                          </span>
                          <span className="mt-1 block text-white font-sans font-medium truncate">
                            {op.filename}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            Method Used
                          </span>
                          <span className="mt-1 block text-blue-300 font-sans font-medium">
                            {getHumanOpModeLabel(op.mode)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            Image Size
                          </span>
                          <span className="mt-1 block text-slate-200">
                            {op.dimensions}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            Data Size
                          </span>
                          <span className="mt-1 block text-slate-200">
                            {op.payloadBytes !== null ? formatBytes(op.payloadBytes) : "—"}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            Quality / Score
                          </span>
                          <span className="mt-1 block text-emerald-400">
                            {op.psnrDb !== null
                              ? `${op.psnrDb} dB (Clean)`
                              : op.suitabilityScore !== null
                              ? `${op.suitabilityScore} / 100`
                              : "Verified"}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            Time Taken
                          </span>
                          <span className="mt-1 block text-slate-200">
                            {op.durationMs} ms
                          </span>
                        </div>
                        <div className="col-span-2">
                          <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                            SHA-256 Verification Hash
                          </span>
                          <span className="mt-1 block text-slate-400 truncate">
                            {op.sha256 ?? "Not recorded"}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
