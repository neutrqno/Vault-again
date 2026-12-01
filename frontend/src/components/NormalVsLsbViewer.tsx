import { useEffect, useState } from "react";
import type { RegionBox } from "../api/client";

export type ViewerLayer = "normal" | "lsb" | "split" | "extra";

interface NormalVsLsbViewerProps {
  normalSrc: string | null;
  lsbSrc?: string | null;
  extraSrc?: string | null;
  extraLabel?: string;
  alt?: string;
  imageWidth?: number;
  imageHeight?: number;
  highlightBox?: RegionBox | null;
  highlightLabel?: string;
  pixelZoom?: "fit" | "1:1";
  defaultLayer?: ViewerLayer;
  compact?: boolean;
}

/**
 * Generates an amplified RGB LSB bit-plane image URL in-browser from a normal image URL
 * whenever a precomputed server LSB map isn't already supplied.
 */
function useClientLsbUrl(normalSrc: string | null, serverLsbSrc?: string | null): string | null {
  const [clientLsbUrl, setClientLsbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (serverLsbSrc || !normalSrc) {
      setClientLsbUrl(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      try {
        const maxDim = 900;
        const scale = Math.min(1, maxDim / Math.max(1, img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * scale));
        const h = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, w, h);
        const frame = ctx.getImageData(0, 0, w, h);
        const data = frame.data;
        for (let i = 0; i < data.length; i += 4) {
          data[i] = (data[i] & 1) * 255;
          data[i + 1] = (data[i + 1] & 1) * 255;
          data[i + 2] = (data[i + 2] & 1) * 255;
          data[i + 3] = 255;
        }
        ctx.putImageData(frame, 0, 0);
        if (!cancelled) {
          setClientLsbUrl(canvas.toDataURL("image/png"));
        }
      } catch {
        // Ignore cross-origin or canvas errors cleanly
      }
    };
    img.src = normalSrc;

    return () => {
      cancelled = true;
    };
  }, [normalSrc, serverLsbSrc]);

  return serverLsbSrc ?? clientLsbUrl;
}

export function NormalVsLsbViewer({
  normalSrc,
  lsbSrc,
  extraSrc,
  extraLabel = "Detail Map",
  alt = "Selected image",
  imageWidth,
  imageHeight,
  highlightBox,
  highlightLabel = "AI Best Spot",
  pixelZoom = "fit",
  defaultLayer = "normal",
  compact = false,
}: NormalVsLsbViewerProps) {
  const [layer, setLayer] = useState<ViewerLayer>(defaultLayer);
  const resolvedLsbSrc = useClientLsbUrl(normalSrc, lsbSrc);

  const renderOverlay = () => {
    if (!highlightBox || !imageWidth || !imageHeight) return null;
    const badgeText =
      compact && highlightLabel.startsWith("AI Pick:")
        ? "AI Spot"
        : highlightLabel;
    return (
      <div
        aria-hidden="true"
        title={highlightLabel}
        className="pointer-events-none absolute border-2 border-lime-400 bg-lime-400/10 rounded-sm shadow-[0_0_0_1px_rgba(0,0,0,0.6)] overflow-hidden"
        style={{
          left: `${(highlightBox.x / imageWidth) * 100}%`,
          top: `${(highlightBox.y / imageHeight) * 100}%`,
          width: `${(highlightBox.width / imageWidth) * 100}%`,
          height: `${(highlightBox.height / imageHeight) * 100}%`,
        }}
      >
        <span className="inline-block max-w-full whitespace-nowrap truncate bg-lime-400 text-slate-950 text-[9px] font-bold px-1.5 py-0.5 rounded-br leading-none">
          {badgeText}
        </span>
      </div>
    );
  };

  if (!normalSrc && !lsbSrc && !extraSrc) {
    return null;
  }

  const maxH = compact ? "max-h-[240px]" : "max-h-[340px]";

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Image view mode"
          className="inline-flex items-center rounded-xl border border-white/10 bg-[#0B0F1A] p-1 gap-0.5"
        >
          <button
            type="button"
            onClick={() => setLayer("normal")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layer === "normal"
                ? "bg-[#3B82F6] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Normal
          </button>
          <button
            type="button"
            onClick={() => setLayer("lsb")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layer === "lsb"
                ? "bg-[#3B82F6] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            LSB View
          </button>
          <button
            type="button"
            onClick={() => setLayer("split")}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layer === "split"
                ? "bg-[#3B82F6] text-white"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Side by Side
          </button>
          {extraSrc && (
            <button
              type="button"
              onClick={() => setLayer("extra")}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                layer === "extra"
                  ? "bg-[#3B82F6] text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {extraLabel}
            </button>
          )}
        </div>
      </div>

      {layer === "split" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-2 space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-medium text-slate-300">Normal Image</span>
              <span className="text-[11px] text-slate-500">What people see</span>
            </div>
            <div className="relative overflow-hidden rounded-lg flex justify-center bg-black/40">
              <div className="relative inline-block">
                {normalSrc && (
                  <img
                    src={normalSrc}
                    alt={`${alt} (Normal view)`}
                    referrerPolicy="no-referrer"
                    className={`w-full ${maxH} object-contain block rounded-lg`}
                  />
                )}
                {renderOverlay()}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-2 space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-medium text-lime-300">LSB Bit-Plane</span>
              <span className="text-[11px] text-slate-500">Hidden bit layer</span>
            </div>
            <div className="relative overflow-hidden rounded-lg flex justify-center bg-black/40">
              <div className="relative inline-block">
                {resolvedLsbSrc ? (
                  <img
                    src={resolvedLsbSrc}
                    alt={`${alt} (LSB view)`}
                    referrerPolicy="no-referrer"
                    className={`w-full ${maxH} object-contain block rounded-lg`}
                  />
                ) : (
                  <div className="py-12 px-4 text-center text-xs text-slate-500">
                    Generating LSB view...
                  </div>
                )}
                {renderOverlay()}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="relative rounded-xl border border-white/10 bg-[#0B0F1A] p-2 overflow-auto">
          <div className="relative w-fit mx-auto">
            {layer === "normal" && normalSrc && (
              <img
                src={normalSrc}
                alt={`${alt} (Normal view)`}
                referrerPolicy="no-referrer"
                className={
                  pixelZoom === "1:1"
                    ? "max-w-none rounded-lg block"
                    : `w-full ${maxH} object-contain rounded-lg block`
                }
              />
            )}
            {layer === "lsb" &&
              (resolvedLsbSrc ? (
                <img
                  src={resolvedLsbSrc}
                  alt={`${alt} (LSB bit-plane view)`}
                  referrerPolicy="no-referrer"
                  className={
                    pixelZoom === "1:1"
                      ? "max-w-none rounded-lg block"
                      : `w-full ${maxH} object-contain rounded-lg block`
                  }
                />
              ) : (
                <div className="py-14 px-8 text-center text-xs text-slate-400">
                  Generating LSB bit-plane view...
                </div>
              ))}
            {layer === "extra" && extraSrc && (
              <img
                src={extraSrc}
                alt={`${alt} (${extraLabel})`}
                referrerPolicy="no-referrer"
                className={
                  pixelZoom === "1:1"
                    ? "max-w-none rounded-lg block"
                    : `w-full ${maxH} object-contain rounded-lg block`
                }
              />
            )}
            {(layer === "normal" || layer === "lsb") && renderOverlay()}
          </div>
        </div>
      )}

      {(layer === "lsb" || layer === "split") && (
        <p className="text-[11px] text-slate-400 leading-relaxed">
          LSB View amplifies the least-significant bits of each pixel so you can visually compare the normal photo against its hidden bit layer.
        </p>
      )}
    </div>
  );
}
