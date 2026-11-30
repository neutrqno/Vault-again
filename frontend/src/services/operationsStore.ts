import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Timestamp,
} from "firebase/firestore";
import type { AggregateStats, OperationRecord } from "../api/client";
import { db, handleFirestoreError, OperationType } from "./firebase";

const MAX_OPERATIONS = 100;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned || `op_${Date.now()}`;
}

export function computeAggregateStats(operations: OperationRecord[]): AggregateStats {
  let embedCount = 0;
  let extractCount = 0;
  let analyzeCount = 0;
  let suitabilitySum = 0;
  let suitabilityCount = 0;
  let psnrSum = 0;
  let psnrCount = 0;

  for (const op of operations) {
    if (op.type === "Embed") embedCount++;
    else if (op.type === "Extract") extractCount++;
    else if (op.type === "Analyze") analyzeCount++;

    if (op.suitabilityScore !== null && Number.isFinite(op.suitabilityScore)) {
      suitabilitySum += op.suitabilityScore;
      suitabilityCount++;
    }
    if (op.psnrDb !== null && Number.isFinite(op.psnrDb)) {
      psnrSum += op.psnrDb;
      psnrCount++;
    }
  }

  return {
    totalOperations: operations.length,
    embedCount,
    extractCount,
    analyzeCount,
    averageSuitability:
      suitabilityCount > 0
        ? Number((suitabilitySum / suitabilityCount).toFixed(1))
        : null,
    meanPsnrDb:
      psnrCount > 0 ? Number((psnrSum / psnrCount).toFixed(2)) : null,
  };
}

function timestampToMs(ts: unknown): number {
  if (ts && typeof ts === "object" && "toMillis" in ts && typeof (ts as Timestamp).toMillis === "function") {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
}

export function subscribeUserOperations(
  uid: string,
  onUpdate: (operations: OperationRecord[], stats: AggregateStats) => void
): () => void {
  const colPath = `users/${uid}/operations`;
  const q = query(
    collection(db, "users", uid, "operations"),
    where("ownerId", "==", uid),
    limit(MAX_OPERATIONS)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const withTime = snapshot.docs.map((snap) => {
        const d = snap.data();
        const ms = timestampToMs(d.createdAt);
        const record: OperationRecord = {
          id: typeof d.id === "string" ? d.id : snap.id,
          timestamp: new Date(ms).toISOString(),
          type:
            d.type === "Embed" || d.type === "Extract" || d.type === "Analyze"
              ? d.type
              : "Analyze",
          filename: typeof d.filename === "string" ? d.filename : "carrier.png",
          mode: typeof d.mode === "string" ? d.mode : "adaptive",
          dimensions: typeof d.dimensions === "string" ? d.dimensions : "—",
          payloadBytes: typeof d.payloadBytes === "number" ? d.payloadBytes : null,
          psnrDb: typeof d.psnrDb === "number" ? d.psnrDb : null,
          suitabilityScore:
            typeof d.suitabilityScore === "number" ? d.suitabilityScore : null,
          sha256: typeof d.sha256 === "string" ? d.sha256 : null,
          durationMs: typeof d.durationMs === "number" ? d.durationMs : 0,
          status: d.status === "Error" ? "Error" : "Success",
        };
        return { ms, record };
      });
      withTime.sort((a, b) => b.ms - a.ms);
      const records = withTime.map((item) => item.record);
      onUpdate(records, computeAggregateStats(records));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function recordUserOperation(
  uid: string,
  entry: Omit<OperationRecord, "id" | "timestamp">
): Promise<void> {
  const rawId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12).toUpperCase()
      : `OP${Date.now()}`;
  const id = sanitizeId(rawId);
  const docPath = `users/${uid}/operations/${id}`;

  const payload = {
    id,
    ownerId: uid,
    type: entry.type,
    filename: (entry.filename || "carrier.png").slice(0, 255),
    mode: (entry.mode || "adaptive").slice(0, 40),
    dimensions: (entry.dimensions || "0x0").slice(0, 40),
    payloadBytes:
      entry.payloadBytes !== null && Number.isFinite(entry.payloadBytes)
        ? Math.max(0, Math.round(entry.payloadBytes))
        : null,
    psnrDb:
      entry.psnrDb !== null && Number.isFinite(entry.psnrDb)
        ? Number(entry.psnrDb)
        : null,
    suitabilityScore:
      entry.suitabilityScore !== null && Number.isFinite(entry.suitabilityScore)
        ? Math.min(100, Math.max(0, Number(entry.suitabilityScore)))
        : null,
    sha256: entry.sha256 ? entry.sha256.slice(0, 128) : null,
    durationMs: Math.max(0, Math.round(entry.durationMs || 0)),
    status: entry.status === "Error" ? "Error" : "Success",
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "users", uid, "operations", id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function clearUserOperations(uid: string): Promise<void> {
  const colPath = `users/${uid}/operations`;
  try {
    const q = query(
      collection(db, "users", uid, "operations"),
      where("ownerId", "==", uid),
      limit(MAX_OPERATIONS)
    );
    const snap = await getDocs(q);
    if (snap.empty) return;

    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch (error) {
    // Fallback to single deletes if batch fails on partial permissions
    try {
      const q = query(
        collection(db, "users", uid, "operations"),
        where("ownerId", "==", uid),
        limit(MAX_OPERATIONS)
      );
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    } catch (innerErr) {
      handleFirestoreError(innerErr, OperationType.DELETE, colPath);
    }
    void error;
  }
}
