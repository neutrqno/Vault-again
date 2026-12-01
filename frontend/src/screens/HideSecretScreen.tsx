import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  Sparkles,
  Unlock,
  X,
} from "lucide-react";
import {
  encodeStegoImage,
  type EncodeResult,
  type InspectResult,
  type RegionBox,
  type StegoMode,
} from "../api/client";
import { formatBytes, validateLosslessFile } from "../components/ImageDropzone";
import { NormalVsLsbViewer } from "../components/NormalVsLsbViewer";
import { buildConfidentialFileEnvelope } from "../utils/formatHuman";

interface HideSecretScreenProps {
  coverFile: File | null;
  analysisResult: InspectResult | null;
  isAnalyzing?: boolean;
  analysisError?: string | null;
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
    return { label: "Good", segments: 3, entropyBits, tone: "fair" };
  }
  return { label: "Strong", segments: 4, entropyBits, tone: "strong" };
}

function generateStrongPasskey(length = 20): string {
  const charset =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*-_";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => charset[b % charset.length]).join("");
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function convertCoverToLosslessPngIfNeeded(file: File): Promise<{
  file: File;
  converted: boolean;
}> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mime = file.type.toLowerCase();
  const isAlreadyLossless =
    ext === "png" ||
    ext === "bmp" ||
    ext === "tiff" ||
    ext === "tif" ||
    mime === "image/png" ||
    mime === "image/bmp" ||
    mime === "image/x-ms-bmp" ||
    mime === "image/tiff";

  if (isAlreadyLossless) {
    return { file, converted: false };
  }

  if (file.size > 32 * 1024 * 1024) {
    throw new Error("Image exceeds the 32 MB maximum upload size.");
  }
  if (!mime.startsWith("image/") && !/\.(jpg|jpeg|webp|gif|avif)$/i.test(file.name)) {
    throw new Error(`Unsupported file "${file.name}". Please choose an image file.`);
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    const url = URL.createObjectURL(file);
    el.onload = () => {
      URL.revokeObjectURL(url);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not load "${file.name}".`));
    };
    el.src = url;
  });

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, img.naturalWidth);
  canvas.height = Math.max(1, img.naturalHeight);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable.");
  }
  ctx.drawImage(img, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((res) => {
      if (res) resolve(res);
      else reject(new Error("Could not convert cover photo to PNG."));
    }, "image/png");
  });

  const pngName = (file.name.replace(/\.[^.]+$/, "") || "cover") + ".png";
  return {
    file: new File([blob], pngName, { type: "image/png" }),
    converted: true,
  };
}

interface SecretImageAttachment {
  filename: string;
  mime: string;
  base64: string;
  previewUrl: string;
  byteSize: number;
  wasOptimized: boolean;
}

async function compressSecretImageToBudget(
  file: File,
  maxEmbeddedBytes: number,
  overheadBytes: number
): Promise<SecretImageAttachment> {
  const rawBuffer = await file.arrayBuffer();
  const rawB64 = arrayBufferToBase64(rawBuffer);
  const safeBase64Budget = Math.max(128, maxEmbeddedBytes - overheadBytes - 16);

  // Keep exact original bytes whenever it fits cleanly
  if (rawB64.length <= safeBase64Budget) {
    return {
      filename: file.name,
      mime: file.type || "image/png",
      base64: rawB64,
      previewUrl: URL.createObjectURL(file),
      byteSize: rawB64.length,
      wasOptimized: false,
    };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    const url = URL.createObjectURL(file);
    el.onload = () => {
      URL.revokeObjectURL(url);
      resolve(el);
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read attached confidential image."));
    };
    el.src = url;
  });

  const scales = [1, 0.8, 0.65, 0.5, 0.38, 0.28, 0.2, 0.14, 0.09, 0.06, 0.04];
  const qualities = [0.88, 0.74, 0.58, 0.42, 0.28, 0.18];
  const baseName = file.name.replace(/\.[^.]+$/, "") || "secret-image";

  let smallestCandidate: SecretImageAttachment | null = null;

  for (const scale of scales) {
    const w = Math.max(20, Math.round(img.naturalWidth * scale));
    const h = Math.max(20, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;
    ctx.drawImage(img, 0, 0, w, h);

    for (const mime of ["image/webp", "image/jpeg"] as const) {
      const ext = mime === "image/webp" ? "webp" : "jpg";
      for (const q of qualities) {
        const dataUrl = canvas.toDataURL(mime, q);
        if (!dataUrl.startsWith(`data:${mime}`)) continue;
        const b64 = dataUrl.split(",")[1] ?? "";
        if (!b64) continue;

        const candidate: SecretImageAttachment = {
          filename: `${baseName}.${ext}`,
          mime,
          base64: b64,
          previewUrl: dataUrl,
          byteSize: b64.length,
          wasOptimized: true,
        };

        if (!smallestCandidate || b64.length < smallestCandidate.byteSize) {
          smallestCandidate = candidate;
        }
        if (b64.length <= safeBase64Budget) {
          return candidate;
        }
      }
    }
  }

  if (smallestCandidate && smallestCandidate.byteSize < rawB64.length) {
    return smallestCandidate;
  }

  return {
    filename: file.name,
    mime: file.type || "image/png",
    base64: rawB64,
    previewUrl: URL.createObjectURL(file),
    byteSize: rawB64.length,
    wasOptimized: false,
  };
}

export function HideSecretScreen({
  coverFile,
  analysisResult,
  isAnalyzing = false,
  analysisError = null,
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
  const secretImageInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);

  const [secretKind, setSecretKind] = useState<"text" | "image">("text");
  const [message, setMessage] = useState("");
  const [secretImageSourceFile, setSecretImageSourceFile] = useState<File | null>(null);
  const [secretImageAttachment, setSecretImageAttachment] =
    useState<SecretImageAttachment | null>(null);
  const [imageFitNotice, setImageFitNotice] = useState<string | null>(null);
  const [attachingImage, setAttachingImage] = useState(false);

  const [encryptEnabled, setEncryptEnabled] = useState(true);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [copiedPasskey, setCopiedPasskey] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [encodeResult, setEncodeResult] = useState<EncodeResult | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);

  useEffect(() => {
    setEncodeResult(null);
    setSubmitError(null);
    if (!coverFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(coverFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [coverFile]);

  useEffect(() => {
    const url = secretImageAttachment?.previewUrl;
    return () => {
      if (url && url.startsWith("blob:")) {
        URL.revokeObjectURL(url);
      }
    };
  }, [secretImageAttachment]);

  const imgW = analysisResult?.imageInfo.width ?? 0;
  const imgH = analysisResult?.imageInfo.height ?? 0;
  const aiRec = analysisResult?.aiRecommendation ?? null;

  const effectiveBox: RegionBox | null = useMemo(() => {
    if (selectedMode === "ai_spot" && aiRec) return aiRec.box;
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
  }, [selectedMode, aiRec, regionBox, imgW, imgH]);

  const availableCapacityBytes = useMemo(() => {
    if (!analysisResult) return 0;
    if (selectedMode === "ai_spot" && aiRec) {
      return Math.max(0, Math.floor((aiRec.box.width * aiRec.box.height * 3) / 8) - 9);
    }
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
  }, [analysisResult, selectedMode, aiRec, effectiveBox]);

  const serializedPayload = useMemo(() => {
    if (secretKind === "image" && secretImageAttachment) {
      return buildConfidentialFileEnvelope({
        filename: secretImageAttachment.filename,
        mime: secretImageAttachment.mime,
        base64Data: secretImageAttachment.base64,
        note: message,
      });
    }
    return message;
  }, [secretKind, secretImageAttachment, message]);

  const messageBytes = useMemo(
    () => new TextEncoder().encode(serializedPayload).length,
    [serializedPayload]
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
    if (totalEmbeddedBytes === 0) return "Ready (0% used)";
    if (isOverCapacity) return "Too large for this spot";
    const pctText = `${Math.min(100, usagePct).toFixed(1)}%`;
    if (usagePct > 65 || selectedMode === "lsb") return `Noticeable (${pctText} used)`;
    if (usagePct > 30) return `Very well hidden (${pctText} used)`;
    return `Virtually invisible (${pctText} used)`;
  }, [totalEmbeddedBytes, isOverCapacity, usagePct, selectedMode]);

  const strength = useMemo(() => evaluatePassphraseStrength(password), [password]);
  const passwordsMismatch =
    encryptEnabled && confirmPassword.length > 0 && password !== confirmPassword;

  const handleBoxField = (key: keyof RegionBox, value: string) => {
    const raw = Math.max(0, Math.floor(Number(value) || 0));
    const current = effectiveBox ?? { x: 0, y: 0, width: 100, height: 100 };
    const next = { ...current, [key]: raw };
    if (imgW > 0 && imgH > 0) {
      next.x = Math.min(Math.max(0, next.x), Math.max(0, imgW - 1));
      next.y = Math.min(Math.max(0, next.y), Math.max(0, imgH - 1));
      next.width = Math.min(Math.max(1, next.width), Math.max(1, imgW - next.x));
      next.height = Math.min(Math.max(1, next.height), Math.max(1, imgH - next.y));
    }
    onChangeRegionBox(next);
  };

  const noteByteLength = useMemo(
    () => (message.trim() ? new TextEncoder().encode(message.trim()).length + 12 : 0),
    [message]
  );

  // Re-fit attached confidential image cleanly when placement mode, cover image, or lock setting changes
  useEffect(() => {
    if (!secretImageSourceFile || !analysisResult || availableCapacityBytes <= 0) return;
    let cancelled = false;
    const overhead =
      64 +
      Math.min(80, secretImageSourceFile.name.length) +
      noteByteLength +
      (encryptEnabled ? ENCRYPTED_OVERHEAD : 0);

    // Reserve gentle margin inside capacity so Space Used stays safely under 100%
    const targetCap = Math.max(256, availableCapacityBytes - 64);
    const fitsRaw =
      Math.ceil((secretImageSourceFile.size * 4) / 3) + overhead <= targetCap;

    const currentTooBig =
      secretImageAttachment !== null &&
      secretImageAttachment.byteSize + overhead > availableCapacityBytes;
    const canRestoreHigherQuality =
      secretImageAttachment !== null &&
      secretImageAttachment.wasOptimized &&
      (fitsRaw || availableCapacityBytes - (secretImageAttachment.byteSize + overhead) > 4096);

    if (secretImageAttachment && !currentTooBig && !canRestoreHigherQuality) {
      return;
    }

    void compressSecretImageToBudget(secretImageSourceFile, targetCap, overhead).then(
      (packed) => {
        if (!cancelled) {
          setSecretImageAttachment(packed);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [
    secretImageSourceFile,
    analysisResult,
    availableCapacityBytes,
    encryptEnabled,
    noteByteLength,
  ]);

  const handleFileChange = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const picked = files[0];
    try {
      setFileError(null);
      setCoverNotice(null);
      setEncodeResult(null);
      const { file, converted } = await convertCoverToLosslessPngIfNeeded(picked);
      if (converted) {
        setCoverNotice(
          `Converted ${picked.name} to lossless PNG so hidden bits stay protected.`
        );
      }
      onChangeCoverFile(file);
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : validateLosslessFile(picked) || "Unsupported cover image."
      );
    }
  };

  const handleAttachSecretImage = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const picked = files[0];
    if (!picked.type.startsWith("image/") && !/\.(png|jpg|jpeg|webp|bmp|gif|avif)$/i.test(picked.name)) {
      setSubmitError("Please choose a valid image file to hide.");
      return;
    }
    setAttachingImage(true);
    setSubmitError(null);
    setImageFitNotice(null);
    try {
      const overhead =
        64 +
        Math.min(80, picked.name.length) +
        noteByteLength +
        (encryptEnabled ? ENCRYPTED_OVERHEAD : 0);
      const rawEstimatedEmbedded = Math.ceil((picked.size * 4) / 3) + overhead;
      const fullCap = analysisResult?.imageInfo.capacityBytes ?? 0;

      let targetCap = availableCapacityBytes;
      if (
        analysisResult &&
        selectedMode !== "adaptive" &&
        selectedMode !== "lsb" &&
        fullCap > availableCapacityBytes &&
        rawEstimatedEmbedded > Math.max(0, availableCapacityBytes - 256)
      ) {
        onChangeMode("adaptive");
        targetCap = fullCap;
        setImageFitNotice(
          `Switched to Smart Full Image (${formatBytes(fullCap)} space) so your confidential image fits with better clarity.`
        );
      } else if (!targetCap) {
        targetCap = Math.max(64_000, rawEstimatedEmbedded);
      }

      const packed = await compressSecretImageToBudget(
        picked,
        Math.max(256, targetCap - 64),
        overhead
      );
      setSecretImageSourceFile(picked);
      setSecretImageAttachment(packed);
      setSecretKind("image");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not prepare confidential image."
      );
    } finally {
      setAttachingImage(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!coverFile) {
      setSubmitError("Choose a cover image first.");
      return;
    }
    if (isAnalyzing || !analysisResult) {
      setSubmitError(
        analysisError || "Please wait for the image check to finish."
      );
      return;
    }
    if (secretKind === "image" && !secretImageAttachment) {
      setSubmitError("Attach a confidential image or switch back to Text / Pass Keys.");
      return;
    }
    if (serializedPayload.length === 0) {
      setSubmitError("Enter your secret details or attach a confidential image to hide.");
      return;
    }
    if (encryptEnabled) {
      if (!password) {
        setSubmitError("Enter a pass key to lock your secret.");
        return;
      }
      if (password !== confirmPassword) {
        setSubmitError("Pass keys do not match.");
        return;
      }
    }
    if (isOverCapacity) {
      setSubmitError(
        `Your secret (${formatBytes(totalEmbeddedBytes)}) is larger than this hiding spot (${formatBytes(availableCapacityBytes)}). Switch to "Smart Full Image" for more room.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const effectivePassphrase = encryptEnabled ? password : "";
      const result = await encodeStegoImage({
        file: coverFile,
        message: serializedPayload,
        passphrase: effectivePassphrase,
        mode: selectedMode,
        regionBox: selectedMode === "manual" ? effectiveBox : null,
      });
      setEncodeResult(result);
      onEncodeSuccess(result);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Could not hide secret.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!encodeResult) return;
    try {
      const res = await fetch(encodeResult.stegoImageDataUrl);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = encodeResult.suggestedFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    } catch {
      const link = document.createElement("a");
      link.href = encodeResult.stegoImageDataUrl;
      link.download = encodeResult.suggestedFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  const handleGeneratePasskey = () => {
    const generated = generateStrongPasskey(20);
    setEncryptEnabled(true);
    setPassword(generated);
    setConfirmPassword(generated);
    setCopiedPasskey(false);
  };

  const handleCopyPasskey = async () => {
    if (!password) return;
    try {
      await navigator.clipboard.writeText(password);
      setCopiedPasskey(true);
      window.setTimeout(() => setCopiedPasskey(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleInsertTemplate = () => {
    const template = [
      "TITLE: My Private Entry",
      "USERNAME / ID: ",
      "PASS KEY / SECRET: ",
      "NOTES: ",
    ].join("\n");
    setSecretKind("text");
    setMessage((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${template}` : template));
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
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Hide Secret or Confidential Image
          </h1>
          <p className="text-sm text-slate-400">
            Lock private text, pass keys, or an image inside a normal-looking photo and compare Normal vs LSB views.
          </p>
        </div>

        <span className="text-xs font-medium text-blue-300 inline-flex items-center gap-1.5 shrink-0">
          <Lock className="w-4 h-4 text-blue-400" aria-hidden="true" />
          <span>Protected by AES-256 Encryption</span>
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".png,.bmp,.tiff,.tif,.jpg,.jpeg,.webp,image/*"
        className="sr-only"
        onChange={(e) => {
          void handleFileChange(e.target.files);
          e.target.value = "";
        }}
      />

      <input
        ref={secretImageInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          void handleAttachSecretImage(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Cover Preview (Normal vs LSB) + Capacity + Result Output */}
        <div className="lg:col-span-5 space-y-6">
          {/* 1. Cover Image Selection & Normal vs LSB Preview */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
                Your Cover Image
              </span>
              {coverFile && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                >
                  Change Image
                </button>
              )}
            </div>

            {(fileError || analysisError) && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{fileError || analysisError}</span>
              </div>
            )}

            {coverNotice && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2 text-xs text-blue-200">
                {coverNotice}
              </div>
            )}

            {isAnalyzing && coverFile && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-blue-200">
                <Loader2 className="w-4 h-4 text-blue-400 animate-spin shrink-0" aria-hidden="true" />
                <span>Checking image &amp; finding AI hiding spot...</span>
              </div>
            )}

            {!coverFile ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-5 text-center space-y-3">
                <p className="text-sm text-slate-200">Choose a photo to hide your secret in</p>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-xl px-3.5 py-2 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    Upload Cover Image
                  </button>
                  <button
                    type="button"
                    onClick={onLoadSample}
                    className="rounded-xl px-3.5 py-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer"
                  >
                    Try Sample Photo
                  </button>
                  <button
                    type="button"
                    onClick={onGoToAnalysis}
                    className="rounded-xl px-3.5 py-2 bg-[#111827] border border-white/10 text-slate-200 hover:bg-white/5 text-xs font-medium cursor-pointer"
                  >
                    Analyze First
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <NormalVsLsbViewer
                  normalSrc={previewUrl}
                  lsbSrc={analysisResult?.lsbMapDataUrl}
                  alt={coverFile.name}
                  imageWidth={imgW}
                  imageHeight={imgH}
                  highlightBox={
                    selectedMode === "ai_spot" && aiRec
                      ? aiRec.box
                      : selectedMode === "manual"
                      ? effectiveBox
                      : null
                  }
                  highlightLabel={
                    selectedMode === "ai_spot" && aiRec
                      ? `AI Pick: ${aiRec.locationLabel}`
                      : "Selected Region"
                  }
                  compact
                />

                <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
                  <span className="font-sans text-slate-200 truncate max-w-[200px]">
                    {coverFile.name}
                  </span>
                  <span>
                    {analysisResult ? `${imgW}×${imgH} px · ${analysisResult.imageInfo.format}` : "Checking..."}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 2. Space Remaining Meter */}
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
                Space Used
              </span>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  isOverCapacity ? "text-red-400" : "text-blue-400"
                }`}
              >
                {analysisResult ? `${usagePct.toFixed(1)}%` : "—"}
              </span>
            </div>

            <div className="text-xs font-mono text-slate-400 tabular-nums">
              {formatBytes(totalEmbeddedBytes)} used out of{" "}
              {analysisResult ? formatBytes(availableCapacityBytes) : "—"} available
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

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <div>
                Stealth:{" "}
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
              </div>
              {analysisResult && selectedMode !== "adaptive" && selectedMode !== "lsb" && (
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  Full image max: {formatBytes(analysisResult.imageInfo.capacityBytes)}
                </span>
              )}
            </div>

            {isOverCapacity &&
              analysisResult &&
              selectedMode !== "adaptive" &&
              selectedMode !== "lsb" && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeMode("adaptive");
                    setImageFitNotice(null);
                    setSubmitError(null);
                  }}
                  className="w-full rounded-xl py-2 px-3 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/35 text-xs font-semibold text-blue-200 transition-colors cursor-pointer"
                >
                  Switch to Smart Full Image ({formatBytes(analysisResult.imageInfo.capacityBytes)} available)
                </button>
              )}
          </div>

          {/* 3. Output Card (once completed) */}
          {encodeResult && (
            <div
              id="output-card"
              className="rounded-2xl border border-emerald-500/30 bg-[#111827] p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                  <span className="text-xs font-semibold text-white">
                    Protected Image Ready
                  </span>
                </div>
                <span className="text-xs font-mono text-emerald-400 tabular-nums">
                  {encodeResult.metrics.psnrDb} dB quality
                </span>
              </div>

              <NormalVsLsbViewer
                normalSrc={encodeResult.stegoImageDataUrl}
                lsbSrc={encodeResult.lsbMapDataUrl}
                extraSrc={encodeResult.diffMapDataUrl}
                extraLabel="Changes"
                alt="Protected stego image"
                imageWidth={encodeResult.metrics.width}
                imageHeight={encodeResult.metrics.height}
                highlightBox={encodeResult.metrics.regionBox}
                highlightLabel="Hidden Inside"
                defaultLayer="split"
                compact
              />

              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400">
                    Verification Fingerprint (SHA-256)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySha}
                    className="text-[11px] font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    {copiedSha ? "Copied" : "Copy"}
                  </button>
                </div>
                <p className="text-[11px] font-mono text-emerald-400 break-all tabular-nums">
                  {encodeResult.sha256}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  id="download-btn"
                  type="button"
                  onClick={handleDownloadPng}
                  className="flex-1 rounded-xl py-2.5 px-4 bg-[#3B82F6] hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>Download Protected PNG</span>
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
                  <span>Test Unlock Now</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right column: What to hide + Pass key + AI Spot & Mode */}
        <form
          id="embed-form"
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#111827] p-5 sm:p-6 space-y-5"
        >
          {/* AI Recommended Spot Callout */}
          {aiRec && (
            <div className="rounded-xl border border-lime-400/30 bg-[#0B0F1A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-lime-300">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>AI Spot Recommendation: {aiRec.locationLabel}</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {aiRec.reason} (Holds up to {formatBytes(aiRec.safeCapacityBytes)})
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onChangeMode("ai_spot");
                  onChangeRegionBox(aiRec.box);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  selectedMode === "ai_spot"
                    ? "bg-lime-400 text-slate-950"
                    : "bg-lime-400/15 border border-lime-400/40 text-lime-300 hover:bg-lime-400/25"
                }`}
              >
                {selectedMode === "ai_spot" ? "Using AI Spot" : "Use AI Spot"}
              </button>
            </div>
          )}

          {/* Secret Content Switcher: Text/Keys OR Confidential Image */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-200">
                What Do You Want to Hide?
              </span>

              <div className="inline-flex items-center rounded-xl border border-white/10 bg-[#0B0F1A] p-1 gap-1">
                <button
                  type="button"
                  onClick={() => setSecretKind("text")}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    secretKind === "text"
                      ? "bg-[#3B82F6] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Text / Pass Keys
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSecretKind("image");
                    if (!secretImageAttachment) {
                      secretImageInputRef.current?.click();
                    }
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    secretKind === "image"
                      ? "bg-[#3B82F6] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Confidential Image
                </button>
              </div>
            </div>

            {secretKind === "image" && (
              <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-4 space-y-3">
                {attachingImage ? (
                  <div className="flex items-center gap-2 text-xs text-blue-300">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Preparing your confidential image to fit inside the cover...</span>
                  </div>
                ) : secretImageAttachment ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={secretImageAttachment.previewUrl}
                          alt={secretImageAttachment.filename}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {secretImageAttachment.filename}
                          </p>
                          <p className="text-[11px] font-mono text-emerald-400 tabular-nums">
                            Ready to hide · {formatBytes(secretImageAttachment.byteSize)}
                            {secretImageAttachment.wasOptimized ? " · Auto-fitted" : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => secretImageInputRef.current?.click()}
                          className="rounded-lg px-2.5 py-1 text-xs border border-white/10 text-slate-200 hover:bg-white/5 cursor-pointer"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          aria-label="Remove attached image"
                          onClick={() => {
                            setSecretImageSourceFile(null);
                            setSecretImageAttachment(null);
                            setImageFitNotice(null);
                            setSecretKind("text");
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {imageFitNotice && (
                      <p className="text-[11px] text-blue-300 bg-blue-500/10 border border-blue-400/20 rounded-lg px-2.5 py-1.5 leading-snug">
                        {imageFitNotice}
                      </p>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => secretImageInputRef.current?.click()}
                    className="w-full rounded-xl border border-dashed border-white/20 hover:border-blue-400/60 py-5 px-4 flex flex-col items-center gap-2 text-center cursor-pointer transition-colors"
                  >
                    <ImagePlus className="w-5 h-5 text-blue-400" aria-hidden="true" />
                    <span className="text-xs font-medium text-white">
                      Click to choose the confidential image you want to hide
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Automatically sized to fit safely inside your cover photo
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="secret-message" className="text-xs font-medium text-slate-300">
                  {secretKind === "image"
                    ? "Optional Private Note With Image"
                    : "Secret Message, Details, or Pass Keys"}
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleInsertTemplate}
                    className="text-[11px] font-medium text-blue-400 hover:text-blue-300 cursor-pointer"
                  >
                    + Insert Pass-Key Template
                  </button>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {formatBytes(messageBytes)}
                  </span>
                </div>
              </div>
              <textarea
                id="secret-message"
                rows={secretKind === "image" ? 3 : 5}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  secretKind === "image"
                    ? "Optional note or pass key to attach alongside the hidden image..."
                    : "Write or paste any confidential details, pass keys, recovery codes, or private notes..."
                }
                className="auth-input w-full rounded-xl bg-[#0B0F1A] border border-white/10 px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 resize-y transition-all"
              />
            </div>
          </div>

          {/* Pass Key Lock */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0F1A] px-3.5 py-3">
              <div>
                <span className="text-xs font-semibold text-white block">
                  Lock With a Pass Key
                </span>
                <span className="text-xs text-slate-400">
                  {encryptEnabled
                    ? "Only someone with this exact pass key can unlock and read your secret."
                    : "Warning: anyone who extracts the data can read it without a pass key."}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {encryptEnabled && (
                  <button
                    type="button"
                    onClick={handleGeneratePasskey}
                    className="rounded-lg px-2.5 py-1 text-[11px] font-medium bg-blue-500/15 border border-blue-400/30 text-blue-300 hover:bg-blue-500/25 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" aria-hidden="true" />
                    <span>Generate Pass Key</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEncryptEnabled((prev) => !prev)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                    encryptEnabled
                      ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
                      : "bg-[#111827] border-white/10 text-slate-400"
                  }`}
                >
                  {encryptEnabled ? "Locked" : "Unlocked"}
                </button>
              </div>
            </div>

            {encryptEnabled && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="embed-password" className="block text-xs font-medium text-slate-300">
                        Pass Key
                      </label>
                      {password && (
                        <button
                          type="button"
                          onClick={handleCopyPasskey}
                          className="inline-flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300 cursor-pointer"
                        >
                          {copiedPasskey ? (
                            <Check className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3 h-3" aria-hidden="true" />
                          )}
                          <span>{copiedPasskey ? "Copied" : "Copy Key"}</span>
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <KeyRound
                        className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="embed-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a secret pass key"
                        className="auth-input w-full rounded-xl bg-[#0B0F1A] border border-white/10 pl-9 pr-10 py-2.5 text-sm text-white placeholder:text-slate-500 transition-all"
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

                  <div className="space-y-1.5">
                    <label
                      htmlFor="embed-confirm-password"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Confirm Pass Key
                    </label>
                    <div className="relative">
                      <input
                        id="embed-confirm-password"
                        type={showConfirmPassword ? "text" : "password"}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Type pass key again"
                        className={`auth-input w-full rounded-xl bg-[#0B0F1A] border px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 transition-all ${
                          passwordsMismatch ? "border-red-500/70" : "border-white/10"
                        }`}
                      />
                      <button
                        type="button"
                        aria-label={
                          showConfirmPassword ? "Hide confirmation" : "Show confirmation"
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

                {/* Simple Pass Key Strength Meter */}
                <div className="rounded-xl border border-white/10 bg-[#0B0F1A] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">Pass Key Strength</span>
                    <span
                      className={`font-medium ${
                        strength.tone === "strong"
                          ? "text-emerald-400"
                          : strength.tone === "fair"
                          ? "text-amber-400"
                          : "text-slate-400"
                      }`}
                    >
                      {strength.label}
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
                    <p className="text-xs text-red-400">Pass keys do not match.</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Placement Method */}
          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400 block">
              Where to Hide Inside Image
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  { id: "ai_spot", label: "AI Best Spot", desc: "Auto best zone" },
                  { id: "adaptive", label: "Smart Full", desc: "Whole image" },
                  { id: "recommended", label: "Textured", desc: "Detailed zones" },
                  { id: "manual", label: "Custom Box", desc: "Set X / Y" },
                  { id: "lsb", label: "Simple LSB", desc: "Standard scan" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`rounded-xl text-left p-2.5 border transition-colors cursor-pointer ${
                    selectedMode === m.id
                      ? m.id === "ai_spot"
                        ? "bg-lime-400/15 border-lime-400/60 text-white"
                        : m.id === "manual"
                        ? "bg-violet-500/15 border-violet-400/50 text-white"
                        : "bg-blue-500/15 border-blue-400/50 text-white"
                      : "bg-[#0B0F1A] border-white/10 hover:bg-white/5"
                  }`}
                >
                  <span className="text-xs font-semibold text-white block whitespace-nowrap truncate">
                    {m.label}
                  </span>
                  <span className="text-[11px] text-slate-400 block mt-0.5 truncate">
                    {m.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Box Coordinates */}
          {selectedMode === "manual" && effectiveBox && (
            <div className="rounded-xl border border-violet-400/30 bg-[#0B0F1A] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  Custom Box Area (px)
                </span>
                <span className="text-[11px] text-slate-400">
                  Save these 4 numbers to unlock later
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(["x", "y", "width", "height"] as const).map((field) => (
                  <label key={field} className="block space-y-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                      {field === "x" ? "X" : field === "y" ? "Y" : field}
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

          {selectedMode === "recommended" &&
            analysisResult &&
            analysisResult.recommendedCapacityBytes === 0 && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                This image is too smooth for Textured Areas only. Switch to{" "}
                <button
                  type="button"
                  onClick={() => onChangeMode("ai_spot")}
                  className="underline font-semibold text-amber-100 cursor-pointer"
                >
                  AI Best Spot
                </button>{" "}
                or Smart Full instead.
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
            disabled={
              submitting ||
              !coverFile ||
              isAnalyzing ||
              !analysisResult ||
              isOverCapacity
            }
            className="w-full rounded-xl py-3 px-5 bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>
              {submitting
                ? "Locking & Hiding Inside Image..."
                : isAnalyzing
                ? "Checking Image..."
                : encryptEnabled
                ? "Hide & Lock Secret Inside Image"
                : "Hide Secret Inside Image"}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
