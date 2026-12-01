import {
  decodeImageInBrowser,
  encodeImageInBrowser,
  inspectImageInBrowser,
} from "../utils/browserStegoEngine";

export type StegoMode = "ai_spot" | "adaptive" | "recommended" | "manual" | "lsb";
export type DecodeMode = "auto" | StegoMode;
export type CellClassification = "REC" | "LOW" | "AVOID";

export interface RegionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AiSpotCandidate {
  locationLabel: string;
  box: RegionBox;
  cellIds: string[];
  suitabilityScore: number;
  safeCapacityBytes: number;
}

export interface AiSpotRecommendation {
  locationLabel: string;
  reason: string;
  box: RegionBox;
  cellIds: string[];
  suitabilityScore: number;
  safeCapacityBytes: number;
  alternatives: AiSpotCandidate[];
}

export function formatStegoModeLabel(mode: string): string {
  switch (mode) {
    case "ai_spot":
      return "AI Recommended Spot";
    case "adaptive":
      return "Smart Full Image";
    case "recommended":
      return "Textured Areas";
    case "manual":
      return "Custom Box";
    case "lsb":
      return "Standard LSB";
    default:
      return mode;
  }
}

export interface SpatialCell {
  index: number;
  id: string;
  col: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
  suitabilityScore: number;
  classification: CellClassification;
  capacityBytes: number;
  edgeDensityPct: number;
  localVariance: number;
  noiseFloor: number;
  frequencyHistogram: number[];
}

export interface HealthResponse {
  status: string;
  service: string;
}

export interface DiagnosticsResult {
  status: "ok";
  runtime: string;
  cipher: string;
  kdf: string;
  supportedFormats: string[];
  maxUploadBytes: number;
  maxPixels: number;
  sharpReady: boolean;
  cryptoReady: boolean;
  selfTestMs: number;
  timestamp: string;
}

export interface OperationRecord {
  id: string;
  timestamp: string;
  type: "Embed" | "Extract" | "Analyze";
  filename: string;
  mode: string;
  dimensions: string;
  payloadBytes: number | null;
  psnrDb: number | null;
  suitabilityScore: number | null;
  sha256: string | null;
  durationMs: number;
  status: "Success" | "Error";
}

export interface AggregateStats {
  totalOperations: number;
  embedCount: number;
  extractCount: number;
  analyzeCount: number;
  averageSuitability: number | null;
  meanPsnrDb: number | null;
}

export interface OperationsResponse {
  operations: OperationRecord[];
  stats: AggregateStats;
}

export interface ImageInfo {
  width: number;
  height: number;
  totalPixels: number;
  format: string;
  bitDepth: number;
  channels: number;
  colorSpace: string;
  fileSizeBytes: number;
  capacityBytes: number;
  safeCapacityBytes: number;
  maxEncryptedMessageBytes: number;
}

export interface EncodeMetrics {
  width: number;
  height: number;
  format: string;
  mode: StegoMode;
  encrypted: boolean;
  messageBytes: number;
  embeddedBytes: number;
  capacityBytes: number;
  utilizationPercent: number;
  detectabilityEstimate: string;
  changedChannels: number;
  changedPixels: number;
  changedPixelsPercent: number;
  mse: number;
  psnrDb: number;
  durationMs: number;
  regionBox: RegionBox | null;
}

export interface EncodeResult {
  stegoImageDataUrl: string;
  diffMapDataUrl: string;
  lsbMapDataUrl: string;
  sha256: string;
  payloadSha256: string;
  metrics: EncodeMetrics;
  suggestedFilename: string;
}

export interface DecodeResult {
  message: string;
  mode: StegoMode;
  encrypted: boolean;
  payloadBytes: number;
  embeddedBytes: number;
  extractionTimeMs: number;
  sha256: string;
  payloadSha256: string;
  imageInfo: ImageInfo;
}

export interface InspectResult {
  imageInfo: ImageInfo;
  sha256: string;
  analysisStatus: "Optimal" | "Moderate" | "Low Texture";
  meanSuitabilityScore: number;
  edgeDensityPct: number;
  localVariance: number;
  noiseFloor: number;
  recommendedCapacityBytes: number;
  textureBreakdown: {
    highTexturePct: number;
    mediumTexturePct: number;
    lowTexturePct: number;
  };
  lsbParity: {
    rOnesPct: number;
    gOnesPct: number;
    bOnesPct: number;
  };
  vaultHeader: {
    detected: boolean;
    mode: StegoMode | null;
    encrypted: boolean | null;
    embeddedBytes: number | null;
  };
  spatialGrid: SpatialCell[];
  aiRecommendation: AiSpotRecommendation;
  textureMapDataUrl: string;
  lsbMapDataUrl: string;
  durationMs: number;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
  if (!configured) return "";
  if (
    typeof window !== "undefined" &&
    configured.includes("localhost:8000") &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return "";
  }
  return configured.replace(/\/+$/, "");
}

const API_BASE_URL = resolveApiBaseUrl();

async function fetchWithRetry(
  url: string,
  init?: RequestInit,
  maxRetries = 1
): Promise<Response> {
  let lastError: unknown;
  const delays = [450];
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 14_000);
    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
      const isHtmlWarmup = contentType.includes("text/html");
      if (
        (isHtmlWarmup ||
          response.status === 502 ||
          response.status === 503 ||
          response.status === 504) &&
        attempt < maxRetries
      ) {
        await new Promise((r) => setTimeout(r, delays[attempt] ?? 450));
        continue;
      }
      return response;
    } catch (err) {
      window.clearTimeout(timeoutId);
      lastError = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, delays[attempt] ?? 450));
        continue;
      }
    }
  }
  const detail =
    lastError instanceof Error && lastError.message
      ? lastError.message
      : "Network connection error";
  throw new ApiError(
    `Unable to reach the VAULT backend (${detail}). Please try again.`,
    0,
    "NETWORK_ERROR"
  );
}

function isTransportOrProxyFailure(err: unknown): boolean {
  if (!(err instanceof ApiError)) {
    return true;
  }
  if (err.status === 0 || err.code === "NETWORK_ERROR" || err.code === "SERVER_WARMING_UP") {
    return true;
  }
  if (err.status === 502 || err.status === 503 || err.status === 504) {
    return true;
  }
  return false;
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  if (response.status === 413) {
    throw new ApiError(
      "Image exceeds the 32 MB upload limit. Please choose a smaller lossless PNG, BMP, or TIFF.",
      413,
      "PAYLOAD_TOO_LARGE"
    );
  }
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      if (contentType.includes("text/html") || text.trimStart().startsWith("<")) {
        throw new ApiError(
          "The VAULT server is waking up or temporarily unavailable. Please wait a moment and try again.",
          response.status,
          "SERVER_WARMING_UP"
        );
      }
      throw new ApiError(
        `Unexpected response from server (${response.status}). Please try again.`,
        response.status,
        "SERVER_WARMING_UP"
      );
    }
  }
  if (!response.ok) {
    const message =
      typeof data.error === "string"
        ? data.error
        : `Request failed with status ${response.status}.`;
    const code = typeof data.code === "string" ? data.code : "API_ERROR";
    throw new ApiError(message, response.status, code);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  try {
    const response = await fetchWithRetry(`${API_BASE_URL}/health`, undefined, 0);
    return await parseJsonResponse<HealthResponse>(response);
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return { status: "ok", service: "VAULT Local Engine" };
    }
    throw err;
  }
}

export async function fetchDiagnostics(): Promise<{
  diagnostics: DiagnosticsResult;
  roundTripMs: number;
}> {
  const start = performance.now();
  try {
    const response = await fetchWithRetry(`${API_BASE_URL}/api/diagnostics`, undefined, 0);
    const diagnostics = await parseJsonResponse<DiagnosticsResult>(response);
    const roundTripMs = Math.max(1, Math.round(performance.now() - start));
    return { diagnostics, roundTripMs };
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return {
        diagnostics: {
          status: "ok",
          runtime: "Browser WebCrypto",
          cipher: "AES-256-GCM (256-bit authenticated)",
          kdf: "scrypt (N=16384, r=8, p=1)",
          supportedFormats: ["PNG", "BMP (24/32-bit)", "TIFF"],
          maxUploadBytes: 32 * 1024 * 1024,
          maxPixels: 16_777_216,
          sharpReady: true,
          cryptoReady: typeof crypto !== "undefined" && Boolean(crypto.subtle),
          selfTestMs: 1,
          timestamp: new Date().toISOString(),
        },
        roundTripMs: Math.max(1, Math.round(performance.now() - start)),
      };
    }
    throw err;
  }
}

export async function fetchOperations(): Promise<OperationsResponse> {
  try {
    const response = await fetchWithRetry(`${API_BASE_URL}/api/operations`, undefined, 0);
    return await parseJsonResponse<OperationsResponse>(response);
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return {
        operations: [],
        stats: {
          totalOperations: 0,
          embedCount: 0,
          extractCount: 0,
          analyzeCount: 0,
          averageSuitability: null,
          meanPsnrDb: null,
        },
      };
    }
    throw err;
  }
}

export async function clearOperationsHistory(): Promise<OperationsResponse> {
  try {
    const response = await fetchWithRetry(`${API_BASE_URL}/api/operations`, {
      method: "DELETE",
    }, 0);
    return await parseJsonResponse<OperationsResponse>(response);
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return {
        operations: [],
        stats: {
          totalOperations: 0,
          embedCount: 0,
          extractCount: 0,
          analyzeCount: 0,
          averageSuitability: null,
          meanPsnrDb: null,
        },
      };
    }
    throw err;
  }
}

export async function inspectImageFile(file: File): Promise<InspectResult> {
  try {
    const form = new FormData();
    form.append("image", file);
    const response = await fetchWithRetry(`${API_BASE_URL}/api/inspect`, {
      method: "POST",
      body: form,
    });
    return await parseJsonResponse<InspectResult>(response);
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return await inspectImageInBrowser(file);
    }
    throw err;
  }
}

export async function encodeStegoImage(params: {
  file: File;
  message: string;
  passphrase: string;
  mode: StegoMode;
  regionBox?: RegionBox | null;
}): Promise<EncodeResult> {
  try {
    const form = new FormData();
    form.append("image", params.file);
    form.append("message", params.message);
    form.append("passphrase", params.passphrase);
    form.append("mode", params.mode);
    if (params.regionBox) {
      form.append("regionBox", JSON.stringify(params.regionBox));
    }
    const response = await fetchWithRetry(`${API_BASE_URL}/api/encode`, {
      method: "POST",
      body: form,
    });
    return await parseJsonResponse<EncodeResult>(response);
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return await encodeImageInBrowser(params);
    }
    throw err;
  }
}

export async function decodeStegoImage(params: {
  file: File;
  passphrase: string;
  mode: DecodeMode;
  regionBox?: RegionBox | null;
}): Promise<DecodeResult> {
  try {
    const form = new FormData();
    form.append("image", params.file);
    form.append("passphrase", params.passphrase);
    form.append("mode", params.mode);
    if (params.regionBox) {
      form.append("regionBox", JSON.stringify(params.regionBox));
    }
    const response = await fetchWithRetry(`${API_BASE_URL}/api/decode`, {
      method: "POST",
      body: form,
    });
    return await parseJsonResponse<DecodeResult>(response);
  } catch (err) {
    if (isTransportOrProxyFailure(err)) {
      return await decodeImageInBrowser(params);
    }
    throw err;
  }
}
