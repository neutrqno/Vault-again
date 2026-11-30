import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  Key,
  ShieldAlert,
  Unlock,
  Upload,
} from "lucide-react";
import {
  decodeStegoImage,
  formatStegoModeLabel,
  type DecodeMode,
  type DecodeResult,
  type RegionBox,
} from "../api/client";
import { formatBytes, validateLosslessFile } from "../components/ImageDropzone";
import { NormalVsLsbViewer } from "../components/NormalVsLsbViewer";
import { parseConfidentialFileEnvelope } from "../utils/formatHuman";

interface RevealSecretScreenProps {
  initialStegoFile: File | null;
  initialPassword: string;
  initialManualBox: RegionBox | null;
  seedKey?: number;
  onDecodeSuccess: (result: DecodeResult, filename?: string) => void;
}

export function RevealSecretScreen({
  initialStegoFile,
  initialPassword,
  initialManualBox,
  seedKey = 0,
  onDecodeSuccess,
}: RevealSecretScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stegoFile, setStegoFile] = useState<File | null>(initialStegoFile);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imgDimensions, setImgDimensions] = useState<{ w: number; h: number } | null>(
    null
  );
  const [isDragging, setIsDragging] = useState(false);

  const [regionOpen, setRegionOpen] = useState(Boolean(initialManualBox));
  const [extractMode, setExtractMode] = useState<DecodeMode>(
    initialManualBox ? "manual" : "auto"
  );
  const [coordX, setCoordX] = useState(initialManualBox?.x ?? 0);
  const [coordY, setCoordY] = useState(initialManualBox?.y ?? 0);
  const [coordW, setCoordW] = useState(initialManualBox?.width ?? 256);
  const [coordH, setCoordH] = useState(initialManualBox?.height ?? 256);

  const [password, setPassword] = useState(initialPassword);
  const [showPassword, setShowPassword] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decodeResult, setDecodeResult] = useState<DecodeResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (initialStegoFile) {
      setStegoFile(initialStegoFile);
      setDecodeResult(null);
      setError(null);
    }
    if (initialPassword !== undefined) {
      setPassword(initialPassword);
    }
    if (initialManualBox) {
      setRegionOpen(true);
      setExtractMode("manual");
      setCoordX(initialManualBox.x);
      setCoordY(initialManualBox.y);
      setCoordW(initialManualBox.width);
      setCoordH(initialManualBox.height);
    } else if (initialStegoFile) {
      setExtractMode("auto");
      setRegionOpen(false);
    }
  }, [initialStegoFile, initialPassword, initialManualBox, seedKey]);

  useEffect(() => {
    if (!stegoFile) {
      setPreviewUrl(null);
      setImgDimensions(null);
      return;
    }
    const url = URL.createObjectURL(stegoFile);
    setPreviewUrl(url);

    const img = new Image();
    img.onload = () => {
      setImgDimensions({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [stegoFile]);

  const embeddedFile = useMemo(
    () => (decodeResult ? parseConfidentialFileEnvelope(decodeResult.message) : null),
    [decodeResult]
  );

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const picked = files[0];
    const validationError = validateLosslessFile(picked);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError(null);
    setDecodeResult(null);
    setStegoFile(picked);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDecodeResult(null);

    if (!stegoFile) {
      setError("Upload a protected PNG, BMP, or TIFF image first.");
      return;
    }

    setExtracting(true);
    try {
      const result = await decodeStegoImage({
        file: stegoFile,
        passphrase: password,
        mode: extractMode,
        regionBox:
          extractMode === "manual"
            ? { x: coordX, y: coordY, width: coordW, height: coordH }
            : null,
      });
      setDecodeResult(result);
      onDecodeSuccess(result, stegoFile.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not unlock hidden secret.");
    } finally {
      setExtracting(false);
    }
  };

  const handleResetAll = () => {
    setStegoFile(null);
    setPassword("");
    setDecodeResult(null);
    setError(null);
  };

  const handleCopyMessage = async () => {
    if (!decodeResult) return;
    const textToCopy = embeddedFile ? embeddedFile.note || embeddedFile.filename : decodeResult.message;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleDownloadTxt = () => {
    if (!decodeResult) return;
    const content = embeddedFile ? embeddedFile.note || embeddedFile.filename : decodeResult.message;
    const blob = new Blob([content], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "vault-recovered-secret.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadEmbeddedFile = () => {
    if (!embeddedFile) return;
    const link = document.createElement("a");
    link.href = embeddedFile.dataUrl;
    link.download = embeddedFile.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Reveal Hidden Secret
          </h1>
          <p className="text-sm text-slate-400">
            Upload a protected image, compare its Normal vs LSB layers, and enter your pass key to unlock what is inside.
          </p>
        </div>

        <span className="text-xs font-medium text-violet-300 inline-flex items-center gap-1.5 shrink-0">
          <Unlock className="w-4 h-4 text-violet-400" aria-hidden="true" />
          <span>Every recovery is counted in your History</span>
        </span>
      </div>

      <input
        ref={fileInputRef}
        id="file-input"
        type="file"
        accept=".png,.bmp,.tiff,.tif,image/png,image/bmp,image/tiff"
        className="sr-only"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Upload Image + Normal vs LSB Viewer + Region Options */}
        <div className="lg:col-span-5 space-y-5">
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
                Protected Image
              </span>
              {stegoFile && (
                <div className="flex items-center gap-2">
                  <button
                    id="replace-file-btn"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="text-xs font-medium text-slate-400 hover:text-red-300 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {stegoFile && (
              <div className="space-y-3">
                <NormalVsLsbViewer
                  normalSrc={previewUrl}
                  alt={stegoFile.name}
                  imageWidth={imgDimensions?.w}
                  imageHeight={imgDimensions?.h}
                  compact
                />

                <div className="flex items-center justify-between gap-2 text-xs font-mono tabular-nums rounded-xl border border-white/10 bg-[#0B0F1A] px-3 py-2">
                  <span className="font-sans font-medium text-white truncate max-w-[200px]">
                    {stegoFile.name}
                  </span>
                  <span className="text-slate-400">
                    {imgDimensions ? `${imgDimensions.w}×${imgDimensions.h}` : "Loaded"} ·{" "}
                    {formatBytes(stegoFile.size)}
                  </span>
                </div>
              </div>
            )}

            <div
              id="dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setIsDragging(false);
              }}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`rounded-xl border border-dashed px-4 py-5 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                isDragging
                  ? "bg-violet-500/10 border-violet-400"
                  : "bg-[#0B0F1A] border-white/15 hover:border-violet-400/50 hover:bg-violet-500/5"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center shrink-0">
                  <Upload className="w-4 h-4 text-violet-400" aria-hidden="true" />
                </span>
                <p className="text-xs font-medium text-slate-200 truncate">
                  {stegoFile
                    ? "Drop another image here or click to change"
                    : "Drop protected PNG here or click to browse"}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                PNG / BMP / TIFF
              </span>
            </div>
          </div>

          {/* Optional Advanced Scan / Coordinates */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] overflow-hidden">
            <button
              id="region-toggle-btn"
              type="button"
              onClick={() => setRegionOpen((prev) => !prev)}
              className="w-full p-4 flex items-center justify-between text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div>
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200 block">
                  Where to Look (Auto by Default)
                </span>
                <span className="text-xs text-slate-400">
                  Leave on Auto-Find unless you used a Custom Box
                </span>
              </div>
              {regionOpen ? (
                <ChevronUp className="w-4 h-4 text-violet-400" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-violet-400" aria-hidden="true" />
              )}
            </button>

            {regionOpen && (
              <div className="p-4 border-t border-white/10 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "auto", label: "Auto-Find" },
                      { id: "ai_spot", label: "AI Spot" },
                      { id: "adaptive", label: "Smart Full" },
                      { id: "recommended", label: "Textured" },
                      { id: "lsb", label: "Simple LSB" },
                      { id: "manual", label: "Custom Box" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setExtractMode(opt.id)}
                      className={`rounded-xl px-2.5 py-2 text-xs font-medium border transition-colors cursor-pointer ${
                        extractMode === opt.id
                          ? "bg-violet-500/15 border-violet-400/50 text-white"
                          : "bg-[#0B0F1A] border-white/10 text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {extractMode === "manual" && (
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        X Offset
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={coordX}
                        onChange={(e) => setCoordX(Math.max(0, Number(e.target.value) || 0))}
                        className="auth-input w-full rounded-lg bg-[#0B0F1A] border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Y Offset
                      </span>
                      <input
                        type="number"
                        min={0}
                        value={coordY}
                        onChange={(e) => setCoordY(Math.max(0, Number(e.target.value) || 0))}
                        className="auth-input w-full rounded-lg bg-[#0B0F1A] border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Width
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={coordW}
                        onChange={(e) => setCoordW(Math.max(1, Number(e.target.value) || 1))}
                        className="auth-input w-full rounded-lg bg-[#0B0F1A] border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white tabular-nums"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Height
                      </span>
                      <input
                        type="number"
                        min={1}
                        value={coordH}
                        onChange={(e) => setCoordH(Math.max(1, Number(e.target.value) || 1))}
                        className="auth-input w-full rounded-lg bg-[#0B0F1A] border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white tabular-nums"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right column: Pass Key + Recovered Result */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-white/10 bg-[#111827] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
                Enter Your Pass Key
              </span>
              <span className="text-xs text-slate-400">AES-256 Protected</span>
            </div>

            <div className="space-y-2">
              <label htmlFor="reveal-password" className="block text-xs font-medium text-slate-300">
                Pass Key
              </label>
              <div className="relative">
                <input
                  id="reveal-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter pass key (leave blank if it was hidden without one)"
                  className="auth-input w-full rounded-xl bg-[#0B0F1A] border border-white/10 px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 transition-all"
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide pass key" : "Show pass key"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <button
              id="extract-btn"
              type="submit"
              disabled={extracting || !stegoFile}
              className="w-full rounded-xl py-3 px-5 bg-[#7C3AED] hover:bg-violet-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Unlock className="w-4 h-4" aria-hidden="true" />
              <span>{extracting ? "Unlocking Secret..." : "Unlock & Reveal Secret"}</span>
            </button>
          </form>

          {/* Recovered Output Card */}
          <div
            id="output-panel"
            className="rounded-2xl border border-white/10 bg-[#111827] p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                {error ? (
                  <ShieldAlert className="w-4 h-4 text-red-400" aria-hidden="true" />
                ) : decodeResult ? (
                  <Unlock className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Key className="w-4 h-4 text-slate-400" aria-hidden="true" />
                )}
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
                  Recovered Secret
                </span>
              </div>

              {decodeResult && (
                <span className="text-xs font-semibold text-emerald-400">
                  {decodeResult.encrypted ? "Pass Key Verified" : "Unlocked"}
                </span>
              )}
              {error && (
                <span className="text-xs font-semibold text-red-300">
                  Could Not Unlock
                </span>
              )}
            </div>

            {error ? (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400" aria-hidden="true" />
                  <p className="text-sm font-semibold text-red-200">
                    Unable to Reveal Hidden Data
                  </p>
                </div>
                <p className="text-xs text-red-200/90 leading-relaxed">{error}</p>
              </div>
            ) : !decodeResult ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] px-6 py-16 text-center space-y-3">
                <div className="w-11 h-11 rounded-xl bg-violet-500/10 border border-violet-400/20 flex items-center justify-center mx-auto">
                  <Key className="w-5 h-5 text-violet-400" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-slate-100">
                  Ready when you are
                </p>
                <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                  Upload a protected image on the left and enter your pass key above to uncover the hidden message or confidential image.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 rounded-xl border border-white/10 bg-[#0B0F1A] divide-x divide-y sm:divide-y-0 divide-white/10 font-mono tabular-nums overflow-hidden">
                  <div className="p-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-sans block">
                      Secret Size
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-white">
                      {formatBytes(decodeResult.payloadBytes)}
                    </span>
                  </div>
                  <div className="p-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-sans block">
                      Time Taken
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-amber-300">
                      {decodeResult.extractionTimeMs} ms
                    </span>
                  </div>
                  <div className="p-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-sans block">
                      Status
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-emerald-400 font-sans">
                      Authentic
                    </span>
                  </div>
                  <div className="p-3">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 font-sans block">
                      Spot Method
                    </span>
                    <span className="mt-1 block text-xs text-blue-300 font-sans font-medium">
                      {formatStegoModeLabel(decodeResult.mode)}
                    </span>
                  </div>
                </div>

                {embeddedFile ? (
                  <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white">
                        Recovered Confidential Image: {embeddedFile.filename}
                      </span>
                      <button
                        type="button"
                        onClick={handleDownloadEmbeddedFile}
                        className="rounded-lg py-1.5 px-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download Image</span>
                      </button>
                    </div>
                    <img
                      src={embeddedFile.dataUrl}
                      alt={embeddedFile.filename}
                      referrerPolicy="no-referrer"
                      className="max-h-64 rounded-lg border border-white/10 mx-auto object-contain"
                    />
                    {embeddedFile.note && (
                      <pre
                        id="decrypted-message-box"
                        className="text-sm font-mono text-white whitespace-pre-wrap break-words border-t border-white/10 pt-3 leading-relaxed"
                      >
                        {embeddedFile.note}
                      </pre>
                    )}
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-4">
                    <pre
                      id="decrypted-message-box"
                      className="text-sm font-mono text-white whitespace-pre-wrap break-words max-h-[300px] overflow-y-auto leading-relaxed"
                    >
                      {decodeResult.message}
                    </pre>
                  </div>
                )}

                <div className="rounded-xl border border-white/10 bg-[#0B0F1A] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    Check ID: {decodeResult.payloadSha256.slice(0, 12)}...
                    {decodeResult.payloadSha256.slice(-6)}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      id="copy-message-btn"
                      type="button"
                      onClick={handleCopyMessage}
                      className="rounded-lg py-1.5 px-3 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copied ? "Copied" : "Copy Secret"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadTxt}
                      className="rounded-lg py-1.5 px-3 bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Save .txt</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
