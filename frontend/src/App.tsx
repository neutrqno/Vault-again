import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  Grid3X3,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  ScanSearch,
  Settings,
  Shield,
  SlidersHorizontal,
  Unlock,
  User as UserIcon,
  type LucideIcon,
} from "lucide-react";
import {
  clearOperationsHistory,
  fetchDiagnostics,
  fetchHealth,
  fetchOperations,
  formatStegoModeLabel,
  inspectImageFile,
  type AggregateStats,
  type DecodeResult,
  type DiagnosticsResult,
  type EncodeResult,
  type InspectResult,
  type OperationRecord,
  type RegionBox,
  type StegoMode,
} from "./api/client";
import { createSampleCoverFile } from "./components/ImageDropzone";
import { DashboardScreen, type ScreenId } from "./screens/DashboardScreen";
import { ForgotPasswordScreen } from "./screens/ForgotPasswordScreen";
import { HideSecretScreen } from "./screens/HideSecretScreen";
import { HistoryScreen } from "./screens/HistoryScreen";
import { ImageAnalysisScreen } from "./screens/ImageAnalysisScreen";
import { LoginScreen } from "./screens/LoginScreen";
import { RegisterScreen } from "./screens/RegisterScreen";
import { RevealSecretScreen } from "./screens/RevealSecretScreen";
import { SettingsAboutScreen } from "./screens/SettingsAboutScreen";
import {
  computeBoundingBoxForCells,
  SmartRegionSelectionScreen,
} from "./screens/SmartRegionSelectionScreen";
import {
  ensureCurrentUserDoc,
  logout,
  subscribeToAuthState,
  type AuthUser,
} from "./services/authService";
import {
  clearUserOperations,
  recordUserOperation,
  subscribeUserOperations,
} from "./services/operationsStore";

type AuthPath = "/login" | "/register" | "/forgot-password";

const IDLE_LOCK_MS = 15 * 60 * 1000; // 15 minutes

const NAV_ITEMS: Array<{
  id: ScreenId;
  path: string;
  label: string;
  icon: LucideIcon;
}> = [
  { id: "dashboard", path: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "history", path: "/history", label: "History", icon: History },
  {
    id: "image-analysis",
    path: "/image-analysis",
    label: "Analyze Image",
    icon: ScanSearch,
  },
  {
    id: "smart-region-selection",
    path: "/smart-region-selection",
    label: "AI Hiding Spot",
    icon: Grid3X3,
  },
  { id: "hide-secret", path: "/hide-secret", label: "Hide Secret", icon: Lock },
  {
    id: "reveal-secret",
    path: "/reveal-secret",
    label: "Reveal Secret",
    icon: Unlock,
  },
  {
    id: "settings-about",
    path: "/settings-about",
    label: "How It Works",
    icon: SlidersHorizontal,
  },
];

function isAuthPath(path: string): path is AuthPath {
  return path === "/login" || path === "/register" || path === "/forgot-password";
}

function screenFromPath(path: string): ScreenId {
  const matched = NAV_ITEMS.find((item) => item.path === path);
  return matched ? matched.id : "dashboard";
}

function pathFromScreen(screen: ScreenId): string {
  const matched = NAV_ITEMS.find((item) => item.id === screen);
  return matched ? matched.path : "/dashboard";
}

function normalizePath(rawPath: string): string {
  const clean = rawPath.replace(/\/+$/, "") || "/";
  if (clean === "/") return "/login";
  return clean;
}

async function dataUrlToPngFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: "image/png" });
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || "Unexpected application error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("VAULT UI error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0F1A] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#111827] border border-red-500/30 p-6 space-y-4">
            <h1 className="text-lg font-semibold text-white">
              VAULT Workspace Error
            </h1>
            <p className="text-xs text-red-300 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-[#3B82F6] hover:bg-blue-500 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== "undefined" ? normalizePath(window.location.pathname) : "/login"
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [apiHealth, setApiHealth] = useState<"checking" | "ok" | "offline">(
    "checking"
  );
  const [diagnostics, setDiagnostics] = useState<DiagnosticsResult | null>(null);
  const [diagRoundTripMs, setDiagRoundTripMs] = useState<number | null>(null);

  const [operations, setOperations] = useState<OperationRecord[]>([]);
  const [stats, setStats] = useState<AggregateStats>({
    totalOperations: 0,
    embedCount: 0,
    extractCount: 0,
    analyzeCount: 0,
    averageSuitability: null,
    meanPsnrDb: null,
  });

  // Shared workflow state across all 6 screens
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [analysisResult, setAnalysisResult] = useState<InspectResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [selectedMode, setSelectedMode] = useState<StegoMode>("ai_spot");
  const [manualCellIndices, setManualCellIndices] = useState<number[]>([]);
  const [regionBox, setRegionBox] = useState<RegionBox | null>(null);

  // Hand-off state from Hide Secret -> Reveal Secret
  const [revealSeedFile, setRevealSeedFile] = useState<File | null>(null);
  const [revealSeedPassword, setRevealSeedPassword] = useState("");
  const [revealSeedBox, setRevealSeedBox] = useState<RegionBox | null>(null);
  const [revealSeedKey, setRevealSeedKey] = useState(0);

  const navigatePath = useCallback((nextPath: string, replace = false) => {
    const clean = normalizePath(nextPath);
    if (typeof window !== "undefined" && window.location.pathname !== clean) {
      if (replace) {
        window.history.replaceState({}, "", clean);
      } else {
        window.history.pushState({}, "", clean);
      }
    }
    setPathname(clean);
    setMenuOpen(false);
  }, []);

  const navigateScreen = useCallback(
    (screen: ScreenId) => {
      navigatePath(pathFromScreen(screen));
    },
    [navigatePath]
  );

  // Sync browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePath(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = subscribeToAuthState((user) => {
      setAuthUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Enforce route protection
  useEffect(() => {
    if (!authReady) return;
    if (!authUser && !isAuthPath(pathname)) {
      navigatePath("/login", true);
    } else if (authUser && isAuthPath(pathname)) {
      navigatePath("/dashboard", true);
    }
  }, [authReady, authUser, pathname, navigatePath]);

  const clearTransientWorkspace = useCallback(() => {
    setCoverFile(null);
    setAnalysisResult(null);
    setAnalysisError(null);
    setManualCellIndices([]);
    setRegionBox(null);
    setRevealSeedFile(null);
    setRevealSeedPassword("");
    setRevealSeedBox(null);
  }, []);

  const handleSignOut = useCallback(
    async (notice?: string) => {
      setMenuOpen(false);
      clearTransientWorkspace();
      try {
        await logout();
      } finally {
        setSessionNotice(notice ?? null);
        navigatePath("/login", true);
      }
    },
    [clearTransientWorkspace, navigatePath]
  );

  // Auto-lock after 15 minutes of inactivity
  useEffect(() => {
    if (!authUser) return;
    let timerId = window.setTimeout(() => {
      void handleSignOut("Session locked after 15 minutes of inactivity.");
    }, IDLE_LOCK_MS);

    const resetTimer = () => {
      window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        void handleSignOut("Session locked after 15 minutes of inactivity.");
      }, IDLE_LOCK_MS);
    };

    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
    ];
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }
    return () => {
      window.clearTimeout(timerId);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [authUser, handleSignOut]);

  // Close top-bar user dropdown on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [menuOpen]);

  const refreshOperations = useCallback(async () => {
    try {
      const data = await fetchOperations();
      setOperations(data.operations);
      setStats(data.stats);
    } catch {
      // Ignore transient fetch errors
    }
  }, []);

  const markApiOnline = useCallback(() => {
    setApiHealth("ok");
    if (!diagnostics) {
      fetchDiagnostics()
        .then(({ diagnostics: diag, roundTripMs }) => {
          setDiagnostics(diag);
          setDiagRoundTripMs(roundTripMs);
        })
        .catch(() => {});
    }
  }, [diagnostics]);

  useEffect(() => {
    let mounted = true;
    const probeBackend = () => {
      fetchHealth()
        .then((res) => {
          if (mounted) setApiHealth(res.status === "ok" ? "ok" : "offline");
        })
        .catch(() => {
          if (mounted) setApiHealth("offline");
        });

      fetchDiagnostics()
        .then(({ diagnostics: diag, roundTripMs }) => {
          if (mounted) {
            setDiagnostics(diag);
            setDiagRoundTripMs(roundTripMs);
            setApiHealth("ok");
          }
        })
        .catch(() => {});
    };

    probeBackend();

    const intervalId = window.setInterval(() => {
      if (apiHealth !== "ok") {
        probeBackend();
      }
    }, 15000);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, [apiHealth]);

  // Subscribe to Firestore operations history once Firebase Auth is ready
  useEffect(() => {
    if (!authReady) return;
    if (!authUser) {
      setOperations([]);
      setStats({
        totalOperations: 0,
        embedCount: 0,
        extractCount: 0,
        analyzeCount: 0,
        averageSuitability: null,
        meanPsnrDb: null,
      });
      return;
    }

    let cancelled = false;
    let unsubOps: (() => void) | null = null;

    void ensureCurrentUserDoc()
      .catch(() => {
        // Non-fatal: operations subscription handles rule/doc checks
      })
      .finally(() => {
        if (cancelled) return;
        unsubOps = subscribeUserOperations(authUser.uid, (ops, nextStats) => {
          setOperations(ops);
          setStats(nextStats);
        });
      });

    return () => {
      cancelled = true;
      if (unsubOps) unsubOps();
    };
  }, [authReady, authUser]);

  const runAnalysisForFile = useCallback(
    async (file: File | null) => {
      setCoverFile(file);
      setAnalysisError(null);
      if (!file) {
        setAnalysisResult(null);
        setManualCellIndices([]);
        setRegionBox(null);
        return;
      }

      setIsAnalyzing(true);
      try {
        const res = await inspectImageFile(file);
        markApiOnline();
        setAnalysisResult(res);
        const recIndices = res.spatialGrid
          .filter((c) => c.classification === "REC")
          .map((c) => c.index);
        setManualCellIndices(recIndices);
        setRegionBox(
          selectedMode === "manual"
            ? computeBoundingBoxForCells(res.spatialGrid, recIndices)
            : selectedMode === "ai_spot"
            ? res.aiRecommendation.box
            : null
        );
        if (authUser) {
          void recordUserOperation(authUser.uid, {
            type: "Analyze",
            filename: file.name,
            mode: selectedMode,
            dimensions: `${res.imageInfo.width}x${res.imageInfo.height}`,
            payloadBytes: res.recommendedCapacityBytes,
            psnrDb: null,
            suitabilityScore: res.meanSuitabilityScore,
            sha256: res.sha256,
            durationMs: res.durationMs,
            status: "Success",
          }).catch(() => {});
        } else {
          await refreshOperations();
        }
      } catch (err) {
        setAnalysisResult(null);
        setAnalysisError(
          err instanceof Error ? err.message : "Image analysis failed."
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [authUser, markApiOnline, refreshOperations, selectedMode]
  );

  const handleResetSample = useCallback(async () => {
    try {
      const sample = await createSampleCoverFile();
      await runAnalysisForFile(sample);
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : "Could not generate sample cover."
      );
    }
  }, [runAnalysisForFile]);

  const handleClearHistory = async () => {
    try {
      if (authUser) {
        await clearUserOperations(authUser.uid);
      }
      const data = await clearOperationsHistory();
      if (!authUser) {
        setOperations(data.operations);
        setStats(data.stats);
      }
    } catch {
      // Ignore
    }
  };

  const handleVerifyInReveal = async (
    result: EncodeResult,
    passphrase: string
  ) => {
    const file = await dataUrlToPngFile(
      result.stegoImageDataUrl,
      result.suggestedFilename
    );
    setRevealSeedFile(file);
    setRevealSeedPassword(passphrase);
    setRevealSeedBox(result.metrics.mode === "manual" ? result.metrics.regionBox : null);
    setRevealSeedKey((prev) => prev + 1);
    navigateScreen("reveal-secret");
  };

  if (!authReady) {
    return (
      <div className="vault-auth-shell min-h-screen bg-[#0B0F1A] text-slate-200 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-medium">
          <Shield className="w-5 h-5 text-blue-400 animate-pulse" aria-hidden="true" />
          <span>Initializing VAULT session...</span>
        </div>
      </div>
    );
  }

  // Public Authentication Routes (/login, /register, /forgot-password)
  if (!authUser) {
    if (pathname === "/register") {
      return (
        <AppErrorBoundary>
          <RegisterScreen
            apiOnline={apiHealth === "ok"}
            onSuccess={() => {
              setSessionNotice(null);
              navigatePath("/dashboard", true);
            }}
            onNavigate={(path) => navigatePath(path)}
          />
        </AppErrorBoundary>
      );
    }

    if (pathname === "/forgot-password") {
      return (
        <AppErrorBoundary>
          <ForgotPasswordScreen
            apiOnline={apiHealth === "ok"}
            onNavigate={(path) => navigatePath(path)}
          />
        </AppErrorBoundary>
      );
    }

    return (
      <AppErrorBoundary>
        <LoginScreen
          apiOnline={apiHealth === "ok"}
          sessionNotice={sessionNotice}
          onSuccess={() => {
            setSessionNotice(null);
            navigatePath("/dashboard", true);
          }}
          onNavigate={(path) => {
            setSessionNotice(null);
            navigatePath(path);
          }}
        />
      </AppErrorBoundary>
    );
  }

  const activeScreen = screenFromPath(pathname);
  const userInitials = (authUser.displayName || authUser.email || "OP")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <AppErrorBoundary>
      <div className="vault-app-shell min-h-screen bg-[#0B0F1A] text-slate-100 flex flex-col lg:flex-row">
        {/* Persistent Dark Navy Sidebar */}
        <aside className="lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#070B14] flex flex-col justify-between">
          <div className="p-4 sm:p-5 space-y-6">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center shrink-0 shadow-lg shadow-blue-950/30">
                  <Shield className="w-4 h-4 text-blue-400" aria-hidden="true" />
                </span>
                <div>
                  <span className="block text-base font-bold tracking-tight text-white leading-none">
                    VAULT
                  </span>
                  <span className="block text-[10px] font-medium text-blue-400 mt-1">
                    Private Image Hiding
                  </span>
                </div>
              </div>
            </div>

            <nav
              aria-label="Primary navigation"
              className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1.5"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeScreen === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateScreen(item.id)}
                    className={`w-full px-3 py-2.5 rounded-xl text-left text-xs sm:text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? "bg-[#3B82F6] text-white"
                        : "text-slate-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? "text-white" : "text-slate-400"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Selected Image & Status in Sidebar Footer */}
          <div className="hidden lg:block p-4 space-y-3 border-t border-white/10">
            <div className="rounded-xl bg-[#111827] border border-white/10 p-3.5 space-y-1 text-xs font-mono tabular-nums">
              <span className="block text-[10px] uppercase tracking-wider text-slate-400 font-sans">
                Selected Image
              </span>
              {coverFile && analysisResult ? (
                <>
                  <p className="font-sans text-xs font-medium text-white truncate">
                    {coverFile.name}
                  </p>
                  <p className="text-slate-400">
                    {analysisResult.imageInfo.width}×{analysisResult.imageInfo.height} ·{" "}
                    {analysisResult.imageInfo.format}
                  </p>
                  <p className="font-sans text-blue-400">
                    {formatStegoModeLabel(selectedMode)}
                  </p>
                </>
              ) : (
                <p className="font-sans text-xs text-slate-500">No image selected</p>
              )}
            </div>

            <div className="px-1 flex items-center gap-2 text-[11px] font-medium text-slate-400">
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
              <span className={apiHealth === "ok" ? "text-emerald-400" : apiHealth === "offline" ? "text-red-300" : "text-slate-400"}>
                {apiHealth === "ok"
                  ? "Engine Ready"
                  : apiHealth === "checking"
                  ? "Checking Engine..."
                  : "Engine Offline"}
              </span>
            </div>
          </div>
        </aside>

        {/* Right Workspace Column: Top Bar + Main Screen Viewport */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Authenticated Top Bar */}
          <header className="h-14 border-b border-white/10 bg-[#0B0F1A]/90 backdrop-blur-sm px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-xs text-slate-400">
              <Shield className="w-4 h-4 text-blue-400" aria-hidden="true" />
              <span className="font-semibold text-white tracking-tight">VAULT</span>
              <span className="hidden sm:inline text-slate-600">/</span>
              <span className="hidden sm:inline text-xs font-medium text-slate-300">
                {NAV_ITEMS.find((i) => i.id === activeScreen)?.label ?? "Dashboard"}
              </span>
            </div>

            {/* User Avatar & Dropdown */}
            <div ref={menuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="Open account menu"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="flex items-center gap-2.5 rounded-full border border-white/10 bg-[#111827] hover:bg-white/5 pl-1.5 pr-3 py-1 transition-colors cursor-pointer"
              >
                <span className="w-7 h-7 rounded-full bg-blue-500/20 border border-blue-400/30 text-blue-300 text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {userInitials || <UserIcon className="w-3.5 h-3.5" />}
                </span>
                <span className="hidden sm:inline text-xs font-medium text-slate-200 max-w-[140px] truncate">
                  {authUser.displayName}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-60 rounded-xl border border-white/10 bg-[#111827] shadow-2xl shadow-black/50 z-50 divide-y divide-white/10 overflow-hidden"
                >
                  <div className="px-4 py-3 space-y-0.5">
                    <p className="text-xs font-semibold text-white truncate">
                      {authUser.displayName}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 truncate">
                      {authUser.email}
                    </p>
                  </div>
                  <div className="py-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigateScreen("settings-about")}
                      className="w-full px-4 py-2 text-left text-xs text-slate-200 hover:bg-white/5 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Settings className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                      <span>Settings / About</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="w-full px-4 py-2 text-left text-xs text-red-300 hover:bg-red-500/10 flex items-center gap-2.5 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5 text-red-400" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </header>

          <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
            {activeScreen === "dashboard" && (
              <DashboardScreen
                apiHealth={apiHealth}
                diagnostics={diagnostics}
                operations={operations}
                stats={stats}
                onNavigate={navigateScreen}
                onClearHistory={handleClearHistory}
              />
            )}

            {activeScreen === "history" && (
              <HistoryScreen
                operations={operations}
                stats={stats}
                onClearHistory={handleClearHistory}
                onQuickAction={(target) => navigateScreen(target)}
              />
            )}

            {activeScreen === "image-analysis" && (
              <ImageAnalysisScreen
                coverFile={coverFile}
                analysisResult={analysisResult}
                isAnalyzing={isAnalyzing}
                error={analysisError}
                onSelectFile={runAnalysisForFile}
                onValidationError={setAnalysisError}
                onResetSample={handleResetSample}
                onRetryAnalysis={() => {
                  if (coverFile) runAnalysisForFile(coverFile);
                }}
                onProceedToRegions={() => navigateScreen("smart-region-selection")}
                onProceedToHide={() => navigateScreen("hide-secret")}
                onUseAiSpotAndHide={() => {
                  if (analysisResult) {
                    setSelectedMode("ai_spot");
                    setRegionBox(analysisResult.aiRecommendation.box);
                  }
                  navigateScreen("hide-secret");
                }}
              />
            )}

            {activeScreen === "smart-region-selection" && (
              <SmartRegionSelectionScreen
                coverFile={coverFile}
                analysisResult={analysisResult}
                selectedMode={selectedMode}
                manualCellIndices={manualCellIndices}
                onChangeSelection={({
                  mode,
                  manualCellIndices: nextIdx,
                  regionBox: box,
                }) => {
                  setSelectedMode(mode);
                  setManualCellIndices(nextIdx);
                  setRegionBox(box);
                }}
                onConfirmAndContinue={() => navigateScreen("hide-secret")}
                onGoToAnalysis={() => navigateScreen("image-analysis")}
                onLoadSample={handleResetSample}
              />
            )}

            {activeScreen === "hide-secret" && (
              <HideSecretScreen
                coverFile={coverFile}
                analysisResult={analysisResult}
                isAnalyzing={isAnalyzing}
                analysisError={analysisError}
                selectedMode={selectedMode}
                regionBox={regionBox}
                onChangeCoverFile={runAnalysisForFile}
                onChangeMode={(mode) => {
                  setSelectedMode(mode);
                  if (mode === "manual" && !regionBox && analysisResult) {
                    setRegionBox(
                      computeBoundingBoxForCells(
                        analysisResult.spatialGrid,
                        manualCellIndices
                      )
                    );
                  } else if (mode === "ai_spot" && analysisResult) {
                    setRegionBox(analysisResult.aiRecommendation.box);
                  }
                }}
                onChangeRegionBox={setRegionBox}
                onEncodeSuccess={(result) => {
                  markApiOnline();
                  if (authUser) {
                    void recordUserOperation(authUser.uid, {
                      type: "Embed",
                      filename: coverFile?.name ?? result.suggestedFilename,
                      mode: result.metrics.mode,
                      dimensions: `${result.metrics.width}x${result.metrics.height}`,
                      payloadBytes: result.metrics.messageBytes,
                      psnrDb: result.metrics.psnrDb,
                      suitabilityScore: analysisResult?.meanSuitabilityScore ?? null,
                      sha256: result.sha256,
                      durationMs: result.metrics.durationMs,
                      status: "Success",
                    }).catch(() => {});
                  } else {
                    void refreshOperations();
                  }
                }}
                onVerifyInReveal={handleVerifyInReveal}
                onGoToAnalysis={() => navigateScreen("image-analysis")}
                onLoadSample={handleResetSample}
              />
            )}

            {activeScreen === "reveal-secret" && (
              <RevealSecretScreen
                initialStegoFile={revealSeedFile}
                initialPassword={revealSeedPassword}
                initialManualBox={revealSeedBox}
                seedKey={revealSeedKey}
                onDecodeSuccess={(result: DecodeResult, filename?: string) => {
                  markApiOnline();
                  if (authUser) {
                    void recordUserOperation(authUser.uid, {
                      type: "Extract",
                      filename: filename || "stego-carrier.png",
                      mode: result.mode,
                      dimensions: `${result.imageInfo.width}x${result.imageInfo.height}`,
                      payloadBytes: result.payloadBytes,
                      psnrDb: null,
                      suitabilityScore: null,
                      sha256: result.sha256,
                      durationMs: result.extractionTimeMs,
                      status: "Success",
                    }).catch(() => {});
                  } else {
                    void refreshOperations();
                  }
                }}
              />
            )}

            {activeScreen === "settings-about" && (
              <SettingsAboutScreen
                apiHealth={apiHealth}
                diagnostics={diagnostics}
                lastRoundTripMs={diagRoundTripMs}
                onDiagnosticsUpdated={(diag, rtt) => {
                  setDiagnostics(diag);
                  setDiagRoundTripMs(rtt);
                  setApiHealth("ok");
                }}
              />
            )}
          </main>
        </div>
      </div>
    </AppErrorBoundary>
  );
}

export default App;
