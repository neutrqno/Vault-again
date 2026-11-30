import { useEffect, useState } from "react";
import { AlertCircle, ArrowRight, Loader2, Radar, RotateCcw } from "lucide-react";
import type { InspectResult } from "../api/client";
import { formatBytes, ImageDropzone } from "../components/ImageDropzone";

interface ImageAnalysisScreenProps {
  coverFile: File | null;
  analysisResult: InspectResult | null;
  isAnalyzing: boolean;
  error: string | null;
  onSelectFile: (file: File | null) => void;
  onValidationError: (msg: string | null) => void;
  onResetSample: () => void;
  onRetryAnalysis: () => void;
  onProceedToRegions: () => void;
  onProceedToHide: () => void;
}

export function ImageAnalysisScreen({
  coverFile,
  analysisResult,
  isAnalyzing,
  error,
  onSelectFile,
  onValidationError,
  onResetSample,
  onRetryAnalysis,
  onProceedToRegions,
  onProceedToHide,
}: ImageAnalysisScreenProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pixelZoom, setPixelZoom] = useState<"fit" | "1:1">("fit");
  const [viewLayer, setViewLayer] = useState<"carrier" | "texture">("carrier");

  useEffect(() => {
    if (!coverFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  const info = analysisResult?.imageInfo;
  const safeRatio =
    info && info.capacityBytes > 0
      ? Math.round((info.safeCapacityBytes / info.capacityBytes) * 100)
      : 0;

  const variancePct = analysisResult
    ? Math.min(100, Math.round((analysisResult.localVariance / 6500) * 100))
    : 0;
  const noisePct = analysisResult
    ? Math.min(100, Math.max(4, Math.round(analysisResult.noiseFloor * 100)))
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <p className="eyebrow text-blue-400">02 / Cover Telemetry</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Image Analysis
          </h1>
          <p className="text-sm text-slate-400">
            Evaluate cover image suitability, capacity, and spatial texture density
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onResetSample}
            className="rounded-xl px-4 py-2 bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap inline-flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-blue-400" aria-hidden="true" />
            <span>Reset Sample</span>
          </button>
          <button
            type="button"
            disabled={!analysisResult || isAnalyzing}
            onClick={onProceedToHide}
            className="rounded-xl px-4 py-2 bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            Direct to Hide Secret
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Dropzone + Large Carrier Preview */}
        <div className="lg:col-span-6 rounded-2xl border border-white/10 bg-[#111827] p-5 shadow-lg shadow-black/25 space-y-5">
          <ImageDropzone
            dropzoneId="dropzone"
            inputId="cover-file-input"
            label="Lossless Cover Image"
            file={coverFile}
            onFileSelect={onSelectFile}
            onValidationError={onValidationError}
            onResetSample={onResetSample}
          />

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-xs text-red-200 flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="w-4 h-4 text-red-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
              {coverFile && (
                <button
                  type="button"
                  onClick={onRetryAnalysis}
                  className="rounded-lg px-2.5 py-1 border border-red-400/40 bg-red-500/20 text-red-100 hover:bg-red-500/30 text-xs font-medium shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {isAnalyzing && (
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 flex items-center gap-3 text-xs font-mono text-blue-200">
              <Loader2
                className="w-4 h-4 text-blue-400 animate-spin shrink-0"
                aria-hidden="true"
              />
              <span>Computing spatial gradient matrix &amp; LSB capacity...</span>
            </div>
          )}

          {!analysisResult ? (
            <div className="rounded-xl border border-white/10 bg-[#0B0F1A] px-6 py-20 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-400/20 flex items-center justify-center mx-auto">
                <Radar className="w-5 h-5 text-blue-400" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-slate-100">
                Upload a lossless image to run backend analysis
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                Supports PNG, 24/32-bit BMP, and TIFF carriers up to 64 MB. Lossy
                formats such as JPEG and WebP are rejected to protect LSB integrity.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center rounded-xl border border-white/10 bg-[#0B0F1A] p-1">
                  <button
                    type="button"
                    onClick={() => setViewLayer("carrier")}
                    className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      viewLayer === "carrier"
                        ? "bg-[#3B82F6] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Carrier
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewLayer("texture")}
                    className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                      viewLayer === "texture"
                        ? "bg-[#3B82F6] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    Texture Map
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setPixelZoom((prev) => (prev === "fit" ? "1:1" : "fit"))
                  }
                  className="rounded-lg px-2.5 py-1.5 border border-white/10 bg-[#0B0F1A] text-[11px] font-semibold uppercase tracking-wider text-blue-400 hover:bg-white/5 transition-colors cursor-pointer"
                >
                  {pixelZoom === "1:1" ? "1:1 Pixel · 100%" : "Fit View"}
                </button>
              </div>

              <div className="relative rounded-xl border border-white/10 bg-[#0B0F1A] p-2 overflow-auto max-h-[380px]">
                <span className="rounded-full px-2.5 py-0.5 bg-[#0B0F1A]/90 border border-white/15 text-[10px] font-semibold uppercase tracking-wider text-blue-300 absolute top-3.5 right-3.5 z-10">
                  {pixelZoom === "1:1" ? "1:1 PIXEL · 100%" : "FIT PREVIEW"}
                </span>
                <img
                  src={
                    viewLayer === "texture"
                      ? analysisResult.textureMapDataUrl
                      : previewUrl ?? analysisResult.textureMapDataUrl
                  }
                  alt={
                    viewLayer === "texture"
                      ? "Computed gradient texture map"
                      : coverFile?.name ?? "Uploaded carrier preview"
                  }
                  referrerPolicy="no-referrer"
                  className={
                    pixelZoom === "1:1"
                      ? "max-w-none mx-auto rounded-lg"
                      : "w-full max-h-[340px] object-contain mx-auto rounded-lg"
                  }
                />
              </div>

              {info && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono rounded-xl border border-white/10 bg-[#0B0F1A] px-3.5 py-2.5 tabular-nums">
                  <span className="text-white truncate max-w-[260px]">
                    {coverFile?.name ?? "carrier.png"}
                  </span>
                  <span className="text-emerald-400">
                    RGB {info.bitDepth * 3}-bit · Lossless
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Stacked Telemetry Cards */}
        <div className="lg:col-span-6 space-y-4">
          {!analysisResult || !info ? (
            <div className="rounded-2xl border border-white/10 bg-[#111827] p-8 text-center space-y-3">
              <span className="eyebrow text-slate-400 block">
                Telemetry Standby
              </span>
              <p className="text-sm text-slate-400">
                Load a PNG, BMP, or TIFF file on the left (or click{" "}
                <strong className="text-slate-200">Reset Sample</strong>) to compute
                dimensions, LSB capacity, edge density, and spatial variance.
              </p>
            </div>
          ) : (
            <>
              {/* 1. Analysis Status */}
              <div className="rounded-2xl border border-white/10 bg-[#111827] p-4 flex flex-wrap items-center justify-between gap-3">
                <span className="eyebrow text-slate-400">Analysis Status</span>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    analysisResult.analysisStatus === "Optimal"
                      ? "bg-emerald-500/15 border border-emerald-500/25 text-emerald-400"
                      : analysisResult.analysisStatus === "Moderate"
                      ? "bg-blue-500/15 border border-blue-400/25 text-blue-300"
                      : "bg-amber-500/15 border border-amber-500/30 text-amber-300"
                  }`}
                >
                  Analysis Complete · {analysisResult.analysisStatus} Cover
                </span>
              </div>

              {/* 2. Image Dimensions & Format */}
              <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-2.5">
                <span className="eyebrow text-slate-400 block">
                  Image Dimensions &amp; Format
                </span>
                <div className="text-lg font-mono font-semibold text-white tabular-nums">
                  {info.width} × {info.height} px · {info.format}-
                  {info.bitDepth * 3} · {formatBytes(info.fileSizeBytes)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 tabular-nums">
                  <span>{info.totalPixels.toLocaleString()} px total</span>
                  <span>
                    {info.colorSpace} ({info.channels} ch)
                  </span>
                </div>
              </div>

              {/* 3. Total Embedding Capacity */}
              <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow text-slate-400">
                    Total Embedding Capacity
                  </span>
                  <span className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-blue-500/15 border border-blue-400/25 text-blue-300">
                    LSB Adaptive
                  </span>
                </div>
                <div className="text-2xl sm:text-3xl font-mono font-bold text-white tabular-nums">
                  {formatBytes(info.capacityBytes)}{" "}
                  <span className="text-sm font-sans font-normal text-slate-400">
                    max payload
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[#0B0F1A] border border-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#3B82F6]"
                    style={{ width: `${safeRatio}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 tabular-nums">
                  <span>3.0 bits/pixel theoretical</span>
                  <span className="text-slate-200">
                    Safe threshold: {formatBytes(info.safeCapacityBytes)}
                  </span>
                </div>
                <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400 tabular-nums">
                  <span>
                    REC Regions:{" "}
                    <strong className="text-emerald-400">
                      {formatBytes(analysisResult.recommendedCapacityBytes)}
                    </strong>
                  </span>
                  <span>
                    Suitability:{" "}
                    <strong className="text-white">
                      {analysisResult.meanSuitabilityScore} / 100
                    </strong>
                  </span>
                </div>
              </div>

              {/* 4. Texture & Edge-Density Indicators */}
              <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow text-slate-400">
                    Texture &amp; Edge-Density Indicators
                  </span>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {analysisResult.durationMs} ms
                  </span>
                </div>

                <div className="space-y-3 text-xs font-mono tabular-nums">
                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-200 font-sans">Edge Density</span>
                      <span className="text-blue-400 font-semibold">
                        {analysisResult.edgeDensityPct}%{" "}
                        {analysisResult.edgeDensityPct >= 50
                          ? "High"
                          : analysisResult.edgeDensityPct >= 20
                          ? "Moderate"
                          : "Low"}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#0B0F1A] border border-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#3B82F6]"
                        style={{
                          width: `${Math.min(100, analysisResult.edgeDensityPct)}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-200 font-sans">Local Variance</span>
                      <span className="text-emerald-400 font-semibold">
                        {analysisResult.localVariance}{" "}
                        {analysisResult.localVariance >= 2000
                          ? "Optimal"
                          : "Smooth"}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#0B0F1A] border border-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${variancePct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-200 font-sans">Noise Floor</span>
                      <span className="text-violet-300 font-semibold">
                        {analysisResult.noiseFloor}{" "}
                        {analysisResult.noiseFloor < 0.25
                          ? "Low / Clean"
                          : "Textured"}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#0B0F1A] border border-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-violet-500"
                        style={{ width: `${noisePct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* LSB Parity & VAULT Header Probe */}
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-400">
                  <span>
                    LSB Ones: R {analysisResult.lsbParity.rOnesPct}% · G{" "}
                    {analysisResult.lsbParity.gOnesPct}% · B{" "}
                    {analysisResult.lsbParity.bOnesPct}%
                  </span>
                  <span
                    className={
                      analysisResult.vaultHeader.detected
                        ? "text-blue-400 font-semibold"
                        : "text-slate-400"
                    }
                  >
                    {analysisResult.vaultHeader.detected
                      ? `VLT1 (${analysisResult.vaultHeader.mode})`
                      : "Clean Carrier"}
                  </span>
                </div>
              </div>

              {/* 5. Full-width CTA */}
              <button
                type="button"
                onClick={onProceedToRegions}
                className="w-full rounded-xl py-3 px-5 bg-[#3B82F6] hover:bg-blue-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 cursor-pointer"
              >
                <span>Proceed to Region Selection</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
