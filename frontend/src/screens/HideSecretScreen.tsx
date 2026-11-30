import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Lock,
  Shield,
  Unlock,
} from "lucide-react";
import {
  encodeStegoImage,
  type EncodeResult,
  type InspectResult,
  type RegionBox,
  type StegoMode,
} from "../api/client";
import { formatBytes, validateLosslessFile } from "../components/ImageDropzone";

interface HideSecretScreenProps {
  coverFile: File | null;
  analysisResult: InspectResult | null;
  selectedMode: StegoMode;
  regionBox: RegionBox | null;
  onChangeCoverFile: (file: File | null) => void;
  onChangeMode: (mode: StegoMode) => void;
  onChangeRegionBox: (box: RegionBox | null) => void;
  onEncodeSuccess: (result: EncodeResult) => void;
  onVerifyInReveal: (result: EncodeResult, passphrase: string) => void;
  onGoToAnalysis: () => void;
  onLoadSample: () => void;
}

const ENCRYPTED_OVERHEAD = 44;

function evaluatePassphraseStrength(pw: string): {
  label: string;
  segments: number;
  entropyBits: number;
  tone: "weak" | "fair" | "strong";
} {
  if (!pw) return { label: "Empty", segments: 0, entropyBits: 0, tone: "weak" };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/[0-9]/.test(pw)) pool += 10;
  if (/[^a-zA-Z0-9]/.test(pw)) pool += 32;
  const entropyBits = Math.round(pw.length * Math.log2(Math.max(1, pool)));
  if (entropyBits < 36) {
    return { label: "Weak", segments: 1, entropyBits, tone: "weak" };
  }
  if (entropyBits < 56) {
    return { label: "Fair", segments: 2, entropyBits, tone: "fair" };
  }
  if (entropyBits < 76) {
    return { label: "Moderate", segments: 3, entropyBits, tone: "fair" };
  }
  return { label: "Strong", segments: 4, entropyBits, tone: "strong" };
}

export function HideSecretScreen({
  coverFile,
  analysisResult,
  selectedMode,
  regionBox,
  onChangeCoverFile,
  onChangeMode,
  onChangeRegionBox,
  onEncodeSuccess,
  onVerifyInReveal,
  onGoToAnalysis,
  onLoadSample,
}: HideSecretScreenProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [message, setMessage] = useState("");
  const [encryptEnabled, setEncryptEnabled] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [encodeResult, setEncodeResult] = useState<EncodeResult | null>(null);
  const [outputView, setOutputView] = useState<"stego" | "diff">("stego");
  const [copiedSha, setCopiedSha] = useState(false);

  useEffect(() => {
    if (!coverFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const imgW = analysisResult?.imageInfo.width ?? 0;
  const imgH = analysisResult?.imageInfo.height ?? 0;

  const effectiveBox: RegionBox | null = useMemo(() => {
    if (selectedMode !== "manual") return null;
    if (regionBox) return regionBox;
    if (imgW > 0 && imgH > 0) {
      return {
        x: 0,
        y: 0,
        width: Math.max(1, Math.floor(imgW / 2)),
        height: Math.max(1, Math.floor(imgH / 2)),
      };
    }
    return null;
  }, [selectedMode, regionBox, imgW, imgH]);

  const availableCapacityBytes = useMemo(() => {
    if (!analysisResult) return 0;
    if (selectedMode === "recommended") {
      return analysisResult.recommendedCapacityBytes;
    }
    if (selectedMode === "manual" && effectiveBox) {
      return Math.max(
        0,
        Math.floor((effectiveBox.width * effectiveBox.height * 3) / 8) - 9
      );
    }
    return analysisResult.imageInfo.capacityBytes;
  }, [analysisResult, selectedMode, effectiveBox]);

  const messageBytes = useMemo(
    () => new TextEncoder().encode(message).length,
    [message]
  );

  const totalEmbeddedBytes =
    messageBytes > 0
      ? messageBytes + (encryptEnabled ? ENCRYPTED_OVERHEAD : 0)
      : 0;

  const usagePct =
    availableCapacityBytes > 0
      ? (totalEmbeddedBytes / availableCapacityBytes) * 100
      : 0;
  const clampedUsagePct = Math.min(100, usagePct);
  const isOverCapacity =
    analysisResult !== null && totalEmbeddedBytes > availableCapacityBytes;

  const detectabilityLabel = useMemo(() => {
    if (totalEmbeddedBytes === 0) return "Negligible (0.00% LSB)";
    if (isOverCapacity) return "Capacity Exceeded";
    const pctText = `${Math.min(100, usagePct).toFixed(2)}%`;
    if (usagePct > 65 || selectedMode === "lsb") return `Elevated (${pctText} cap)`;
    if (usagePct > 30) return `Low (${pctText} cap)`;
    return `Negligible (${pctText} cap)`;
  }, [totalEmbeddedBytes, isOverCapacity, usagePct, selectedMode]);

  const strength = useMemo(() => evaluatePassphraseStrength(password), [password]);
  const passwordsMismatch =
    encryptEnabled && confirmPassword.length > 0 && password !== confirmPassword;

  const handleBoxField = (key: keyof RegionBox, value: string) => {
    const num = Math.max(0, Math.floor(Number(value) || 0));
    const current = effectiveBox ?? { x: 0, y: 0, width: 100, height: 100 };
    onChangeRegionBox({ ...current, [key]: num });
  };

  const handleFileChange = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const picked = files[0];
    const err = validateLosslessFile(picked);
    if (err) {
      setFileError(err);
      return;
    }
    setFileError(null);
    setEncodeResult(null);
    onChangeCoverFile(picked);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!coverFile) {
      setSubmitError("Load a lossless cover image before embedding.");
      return;
    }
    if (!message.trim()) {
      setSubmitError("Enter a confidential message to embed.");
      return;
    }
    if (encryptEnabled) {
      if (!password) {
        setSubmitError("Enter an encryption passphrase.");
        return;
      }
      if (password !== confirmPassword) {
        setSubmitError("Passphrases do not match.");
        return;
      }
    }
    if (isOverCapacity) {
      setSubmitError(
        `Payload (${totalEmbeddedBytes.toLocaleString()} B) exceeds available region capacity (${availableCapacityBytes.toLocaleString()} B).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const effectivePassphrase = encryptEnabled ? password : "";
      const result = await encodeStegoImage({
        file: coverFile,
        message,
        passphrase: effectivePassphrase,
        mode: selectedMode,
        regionBox: selectedMode === "manual" ? effectiveBox : null,
      });
      setEncodeResult(result);
      setOutputView("stego");
      onEncodeSuccess(result);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Embedding failed.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPng = () => {
    if (!encodeResult) return;
    const link = document.createElement("a");
    link.href = encodeResult.stegoImageDataUrl;
    link.download = encodeResult.suggestedFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCopySha = async () => {
    if (!encodeResult) return;
    try {
      await navigator.clipboard.writeText(encodeResult.sha256);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <p className="eyebrow text-blue-400">
            04 / Cryptographic Embedding · AES-256-GCM
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Hide Secret
          </h1>
          <p className="text-sm text-slate-400">
            Encrypt and embed confidential payloads into lossless cover images
          </p>
        </div>

        <div className="rounded-full border border-blue-400/25 bg-blue-500/10 px-4 py-2 flex items-center gap-2 text-xs font-medium text-blue-300 shrink-0">
          <Shield className="w-4 h-4 text-blue-400" aria-hidden="true" />
          <span>AES-256-GCM · scrypt Pipeline</span>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.bmp,.tiff,.tif,image/png,image/bmp,image/tiff"
        className="sr-only"
        onChange={(e) => {
          handleFileChange(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Cover Selection + Live Capacity + Resulting Output */}
        <div className="lg:col-span-5 space-y-6">
          {/* 1. Cover Image Selection & Preview */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 gap-2">
              <span className="eyebrow text-slate-200">
                Cover Image Selection &amp; Preview
              </span>
              <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-emerald-500/15 border border-emerald-500/25 text-emerald-400">
                Lossless
              </span>
            </div>

            {fileError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
              >
                {fileError}
              </div>
            )}

            {!coverFile ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-5 text-center space-y-3">
                <p className="text-sm text-slate-200">No lossless carrier selected</p>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl px-3.5 py-2 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer shadow-sm shadow-blue-600/20"
                  >
                    Upload PNG / BMP / TIFF
                  </button>
                  <button
                    type="button"
                    onClick={onLoadSample}
                    className="rounded-xl px-3.5 py-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer"
                  >
                    Use Sample Forest PNG
                  </button>
                  <a
                    href="/vault-forest-carrier.png"
                    download="vault-forest-carrier.png"
                    className="rounded-xl px-3.5 py-2 bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 text-xs font-medium inline-flex items-center"
                  >
                    Download Sample PNG
                  </a>
                  <button
                    type="button"
                    onClick={onGoToAnalysis}
                    className="rounded-xl px-3.5 py-2 bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 text-xs font-medium cursor-pointer"
                  >
                    Go to Analysis
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="relative rounded-xl border border-white/10 bg-[#0B0F1A] overflow-hidden h-44">
                  {previewUrl && (
                    <img
                      src={previewUrl}
                      alt={coverFile.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-[#0B0F1A]/85 backdrop-blur-sm border-t border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-white truncate">
                      {coverFile.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="rounded-lg px-2.5 py-1 text-xs font-medium bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 whitespace-nowrap cursor-pointer shrink-0"
                    >
                      Change Image
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 rounded-xl border border-white/10 bg-[#0B0F1A] divide-x divide-white/10 text-xs font-mono tabular-nums overflow-hidden">
                  <div className="p-2.5">
                    <span className="eyebrow text-[10px] text-slate-400 block">
                      Dimensions
                    </span>
                    <span className="text-white mt-0.5 block">
                      {analysisResult
                        ? `${analysisResult.imageInfo.width}×${analysisResult.imageInfo.height}`
                        : "..."}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <span className="eyebrow text-[10px] text-slate-400 block">
                      Format
                    </span>
                    <span className="text-slate-200 mt-0.5 block">
                      {analysisResult?.imageInfo.format ?? "—"}
                    </span>
                  </div>
                  <div className="p-2.5">
                    <span className="eyebrow text-[10px] text-slate-400 block">
                      Bit Depth
                    </span>
                    <span className="text-slate-200 mt-0.5 block">
                      {analysisResult
                        ? `${analysisResult.imageInfo.bitDepth * 3}-bit RGB`
                        : "—"}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. Live Capacity Indicator */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="eyebrow text-slate-200">Live Capacity Indicator</span>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  isOverCapacity ? "text-red-400" : "text-blue-400"
                }`}
              >
                {analysisResult ? `${usagePct.toFixed(2)}% Used` : "—"}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs font-mono text-slate-400 tabular-nums">
              <span>
                Payload: {formatBytes(totalEmbeddedBytes)} /{" "}
                {analysisResult ? formatBytes(availableCapacityBytes) : "—"} Available
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-[#0B0F1A] border border-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  isOverCapacity
                    ? "bg-red-500"
                    : usagePct > 75
                    ? "bg-amber-400"
                    : "bg-[#3B82F6]"
                }`}
                style={{ width: `${clampedUsagePct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-slate-400">
                Steganographic Detectability —{" "}
                <strong
                  className={
                    isOverCapacity
                      ? "text-red-400"
                      : usagePct > 65 || selectedMode === "lsb"
                      ? "text-amber-300"
                      : "text-emerald-400"
                  }
                >
                  {detectabilityLabel}
                </strong>
              </span>
            </div>
          </div>

          {/* 3. Resulting Output Card (visible once embedding succeeds) */}
          {encodeResult && (
            <div
              id="output-card"
              className="rounded-2xl border border-emerald-500/30 bg-[#111827] p-5 shadow-lg shadow-black/25 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-white">
                    Embedding Complete · SHA-256 Verified
                  </span>
                </div>

                <div className="flex items-center rounded-xl border border-white/10 bg-[#0B0F1A] p-1">
                  <button
                    type="button"
                    onClick={() => setOutputView("stego")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      outputView === "stego"
                        ? "bg-[#3B82F6] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Stego PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputView("diff")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer ${
                      outputView === "diff"
                        ? "bg-[#3B82F6] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Diff Map
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-2">
                <img
                  src={
                    outputView === "stego"
                      ? encodeResult.stegoImageDataUrl
                      : encodeResult.diffMapDataUrl
                  }
                  alt={
                    outputView === "stego"
                      ? "Steganographic PNG output"
                      : "Modified pixel placement map"
                  }
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[220px] object-contain mx-auto rounded-lg bg-[#0B0F1A]"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow text-[10px] text-slate-400">
                    SHA-256 Digest
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySha}
                    className="text-[11px] font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    {copiedSha ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="text-[11px] font-mono text-emerald-400 break-all tabular-nums">
                  {encodeResult.sha256}
                </p>
              </div>

              <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-[#0B0F1A] divide-x divide-y divide-white/10 font-mono tabular-nums text-xs overflow-hidden">
                <div className="p-2.5">
                  <span className="eyebrow text-[10px] text-slate-400 block">
                    PSNR
                  </span>
                  <span className="text-white font-semibold">
                    {encodeResult.metrics.psnrDb} dB
                  </span>
                </div>
                <div className="p-2.5">
                  <span className="eyebrow text-[10px] text-slate-400 block">
                    MSE
                  </span>
                  <span className="text-white font-semibold">
                    {encodeResult.metrics.mse}
                  </span>
                </div>
                <div className="p-2.5">
                  <span className="eyebrow text-[10px] text-slate-400 block">
                    Pixels Modified
                  </span>
                  <span className="text-slate-200">
                    {encodeResult.metrics.changedPixels.toLocaleString()} (
                    {encodeResult.metrics.changedPixelsPercent}%)
                  </span>
                </div>
                <div className="p-2.5">
                  <span className="eyebrow text-[10px] text-slate-400 block">
                    Duration
                  </span>
                  <span className="text-slate-200">
                    {encodeResult.metrics.durationMs} ms
                  </span>
                </div>
              </div>

              {encodeResult.metrics.mode === "manual" && encodeResult.metrics.regionBox && (
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3 text-xs text-amber-100 space-y-1">
                  <span className="eyebrow text-[10px] text-amber-300 block">
                    Manual Region Box Required for Reveal
                  </span>
                  <p className="font-mono tabular-nums text-[11px] text-amber-100">
                    X: {encodeResult.metrics.regionBox.x}, Y:{" "}
                    {encodeResult.metrics.regionBox.y}, W:{" "}
                    {encodeResult.metrics.regionBox.width}, H:{" "}
                    {encodeResult.metrics.regionBox.height}
                  </p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  id="download-btn"
                  type="button"
                  onClick={handleDownloadPng}
                  className="flex-1 rounded-xl py-2.5 px-4 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-blue-600/20 cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Stego PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onVerifyInReveal(
                      encodeResult,
                      encryptEnabled ? password : ""
                    )
                  }
                  className="flex-1 rounded-xl py-2.5 px-4 bg-violet-500/15 border border-violet-400/30 text-violet-200 hover:bg-violet-500/25 text-xs sm:text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Unlock className="w-4 h-4" aria-hidden="true" />
                  <span>Verify in Reveal</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right column: Confidential Message, Passwords, Strength & Embedding Mode */}
        <form
          id="embed-form"
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#111827] p-5 sm:p-6 shadow-lg shadow-black/25 space-y-5"
        >
          {/* Confidential Message */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="secret-message" className="eyebrow text-slate-200">
                Confidential Message
              </label>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {message.length.toLocaleString()} chars ·{" "}
                {(messageBytes / 1024).toFixed(2)} KB
              </span>
            </div>
            <textarea
              id="secret-message"
              rows={6}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter confidential directive, passphrase, or payload to encrypt and hide..."
              className="auth-input w-full rounded-xl bg-[#0B0F1A] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 resize-y transition-all"
            />
          </div>

          {/* Encryption Toggle + Passwords + 4-Segment Passphrase Entropy */}
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0B0F1A] px-3.5 py-3">
              <div>
                <span className="eyebrow text-slate-200 block">
                  AES-256-GCM Encryption
                </span>
                <span className="text-xs text-slate-400">
                  {encryptEnabled
                    ? "Derives 256-bit key via scrypt (N=16384, r=8, p=1) + 128-bit tag"
                    : "Embeds raw UTF-8 payload without passphrase protection"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEncryptEnabled((prev) => !prev)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                  encryptEnabled
                    ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                    : "bg-[#111827] border-white/10 text-slate-400"
                }`}
              >
                {encryptEnabled ? "Enabled" : "Disabled"}
              </button>
            </div>

            {encryptEnabled && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="embed-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Encryption Password
                    </label>
                    <div className="relative">
                      <input
                        id="embed-password"
                        type={showPassword ? "text" : "password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter AES-256-GCM passphrase"
                        className="auth-input w-full rounded-xl bg-[#0B0F1A] border border-white/10 px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 transition-all"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? "Hide password" : "Show password"}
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

                  <div className="space-y-1.5">
                    <label
                      htmlFor="embed-confirm-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <input
                        id="embed-confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter passphrase"
                        className={`auth-input w-full rounded-xl bg-[#0B0F1A] border px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 transition-all ${
                          passwordsMismatch
                            ? "border-red-500/70"
                            : "border-white/10"
                        }`}
                      />
                      <button
                        type="button"
                        aria-label={
                          showConfirmPassword
                            ? "Hide confirmation"
                            : "Show confirmation"
                        }
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4-Segment Passphrase Entropy Bar */}
                <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="eyebrow text-[10px] text-slate-400">
                      Passphrase Entropy
                    </span>
                    <span
                      className={`text-xs font-mono tabular-nums ${
                        strength.tone === "strong"
                          ? "text-emerald-400"
                          : strength.tone === "fair"
                          ? "text-amber-400"
                          : "text-slate-400"
                      }`}
                    >
                      {strength.label} · {strength.entropyBits} bits
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((seg) => (
                      <div
                        key={seg}
                        className={`h-1.5 rounded-full transition-colors ${
                          seg <= strength.segments
                            ? strength.tone === "strong"
                              ? "bg-emerald-500"
                              : strength.tone === "fair"
                              ? "bg-amber-400"
                              : "bg-red-500"
                            : "bg-slate-800"
                        }`}
                      />
                    ))}
                  </div>
                  {passwordsMismatch && (
                    <p className="text-xs text-red-400">Passphrases do not match.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Embedding Mode */}
          <div className="space-y-2">
            <span className="eyebrow text-slate-400 block">Embedding Mode</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  {
                    id: "adaptive",
                    label: "Adaptive",
                    desc: "Full-frame texture ranking",
                  },
                  {
                    id: "recommended",
                    label: "Recommended",
                    desc: "REC spatial cells only",
                  },
                  {
                    id: "manual",
                    label: "Manual Region",
                    desc: "Custom bounding box",
                  },
                  {
                    id: "lsb",
                    label: "Sequential LSB",
                    desc: "Linear pixel scan",
                  },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`rounded-xl text-left p-3 border transition-colors cursor-pointer ${
                    selectedMode === m.id
                      ? m.id === "manual"
                        ? "bg-violet-500/15 border-violet-400/50 text-white"
                        : "bg-blue-500/15 border-blue-400/50 text-white"
                      : "bg-[#0B0F1A] border-white/10 hover:bg-white/5"
                  }`}
                >
                  <span className="text-xs font-semibold text-white block">
                    {m.label}
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5">
                    {m.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Manual Region Coordinates */}
          {selectedMode === "manual" && effectiveBox && (
            <div className="rounded-xl border border-violet-400/30 bg-[#0B0F1A] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow text-[10px] text-violet-300">
                  Manual Region Coordinates (px)
                </span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Supply exact coordinates in Reveal Secret
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(["x", "y", "width", "height"] as const).map((field) => (
                  <label key={field} className="block space-y-1">
                    <span className="eyebrow text-[10px] text-slate-400 block">
                      {field === "x"
                        ? "X Offset"
                        : field === "y"
                        ? "Y Offset"
                        : field}
                    </span>
                    <input
                      type="number"
                      min={field === "width" || field === "height" ? 1 : 0}
                      value={effectiveBox[field]}
                      onChange={(e) => handleBoxField(field, e.target.value)}
                      className="auth-input w-full rounded-lg bg-[#111827] border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white tabular-nums"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2.5"
            >
              <AlertCircle
                className="w-4 h-4 text-red-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{submitError}</span>
            </div>
          )}

          <button
            id="encrypt-btn"
            type="submit"
            disabled={submitting || !coverFile || isOverCapacity}
            className="w-full rounded-xl py-3 px-5 bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 cursor-pointer"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>
              {submitting
                ? "Encrypting & Embedding Payload..."
                : encryptEnabled
                ? "Encrypt & Embed Secret"
                : "Embed Plaintext Secret"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
