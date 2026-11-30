import { formatStegoModeLabel, type OperationRecord } from "../api/client";
import { formatBytes } from "../components/ImageDropzone";

const FILE_ENVELOPE_PREFIX = "__VAULT_FILE__:";

export interface EmbeddedFilePayload {
  mime: string;
  filename: string;
  dataUrl: string;
  note: string;
}

export function formatRelativeActivityTime(isoTimestamp: string | null | undefined): string {
  if (!isoTimestamp) return "No activity yet";
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return "Recently";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86_400_000);

  const timeStr = date
    .toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })
    .toLowerCase();

  if (dayDiff === 0) return `Today, ${timeStr}`;
  if (dayDiff === 1) return `Yesterday, ${timeStr}`;

  const datePart = date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${datePart}, ${timeStr}`;
}

export function getHumanOpLabel(type: OperationRecord["type"]): string {
  if (type === "Extract") return "Secret recovered";
  if (type === "Embed") return "Protected image";
  return "Image checked";
}

export function getHumanOpSummary(op: OperationRecord): string {
  const bytesLabel =
    op.payloadBytes !== null ? `${op.payloadBytes.toLocaleString()} bytes` : "Ready";
  if (op.type === "Extract") {
    return `Secret recovered (${bytesLabel})`;
  }
  if (op.type === "Embed") {
    return `${op.dimensions} PNG (${bytesLabel})`;
  }
  const scorePart =
    op.suitabilityScore !== null ? ` · ${op.suitabilityScore}/100 suitability` : "";
  return `${op.dimensions} (${formatBytes(op.payloadBytes ?? 0)} max${scorePart})`;
}

export function getHumanOpModeLabel(mode: string): string {
  return formatStegoModeLabel(mode);
}

/**
 * Serializes a confidential file/image (plus optional note) into a compact payload string.
 */
export function buildConfidentialFileEnvelope(params: {
  filename: string;
  mime: string;
  base64Data: string;
  note?: string;
}): string {
  const safeName = params.filename.replace(/[:\r\n]/g, "_").slice(0, 80) || "secret.png";
  const safeMime = params.mime.replace(/[:\r\n]/g, "") || "image/png";
  const cleanNote = (params.note ?? "").trim();
  const header = `${FILE_ENVELOPE_PREFIX}${safeMime}:${safeName}:${params.base64Data}`;
  return cleanNote ? `${header}\n---NOTE---\n${cleanNote}` : header;
}

/**
 * Parses a decrypted payload to check whether it contains an embedded confidential file/image.
 */
export function parseConfidentialFileEnvelope(payload: string): EmbeddedFilePayload | null {
  if (!payload.startsWith(FILE_ENVELOPE_PREFIX)) return null;
  const markerMatch = /\r?\n---NOTE---\r?\n/.exec(payload);
  const head = markerMatch ? payload.slice(0, markerMatch.index) : payload;
  const note = markerMatch
    ? payload.slice(markerMatch.index + markerMatch[0].length)
    : "";

  const rest = head.slice(FILE_ENVELOPE_PREFIX.length);
  const firstColon = rest.indexOf(":");
  if (firstColon < 0) return null;
  const secondColon = rest.indexOf(":", firstColon + 1);
  if (secondColon < 0) return null;

  const mime = rest.slice(0, firstColon) || "application/octet-stream";
  const filename = rest.slice(firstColon + 1, secondColon) || "recovered-file";
  const base64Data = rest.slice(secondColon + 1).replace(/\s+/g, "");
  if (!base64Data) return null;

  return {
    mime,
    filename,
    dataUrl: `data:${mime};base64,${base64Data}`,
    note,
  };
}
