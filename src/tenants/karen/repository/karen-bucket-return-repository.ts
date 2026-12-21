import { mapAxiosError } from '@/src/core/api/client';
import {
  karenBucketReturnApi,
  type RawBucketReturn,
  type RawRef,
} from '../api/karen-bucket-return-api';

export type Ref = { value: string; label: string };

export type DispatchOutcome =
  | { kind: 'success'; name: string; count: number; message: string }
  | { kind: 'error'; message: string };

export type ReceiptOutcome =
  | { kind: 'success'; name: string; count: number; message: string }
  | { kind: 'error'; message: string };

export type ReceiptBatch = { name: string; buckets: string[]; alreadyReceived: string[] };

export type BatchOutcome = { kind: 'success'; batch: ReceiptBatch } | { kind: 'error'; message: string };

export type ScannedBucket = { bucketId: string; scannedTime: string };

/** Frappe-friendly "YYYY-MM-DD HH:MM:SS" from the device clock. */
function now(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** Pull the human message out of a Frappe error body (_server_messages / exc). */
function frappeError(body: { _server_messages?: string; message?: string; exc_type?: string }, fallback: string): string {
  try {
    if (body._server_messages) {
      const arr = JSON.parse(body._server_messages) as string[];
      if (arr.length) return (JSON.parse(arr[0]) as { message?: string }).message || fallback;
    }
  } catch {
    /* fall through */
  }
  return body.message || body.exc_type || fallback;
}

function mapRefs(rows: RawRef[] | undefined): Ref[] {
  return (rows ?? [])
    .filter((r) => !!r.name)
    .map((r) => ({ value: r.name as string, label: r.license_plate || (r.name as string) }));
}

export const karenBucketReturnRepository = {
  /** QR payload is `{"BUCKET-ID":"bucket"}`; fall back to the raw code. */
  extractBucketIdFromScan(raw: string): string | null {
    const text = raw.trim();
    if (text.startsWith('{') && text.endsWith('}')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          const entry = Object.entries(parsed as Record<string, unknown>).find(([, v]) => v === 'bucket');
          if (entry) return entry[0];
        }
      } catch {
        /* not our JSON shape */
      }
      return null;
    }
    return text || null;
  },

  /** ok: empty (or the check can't be reached: saving the dispatch checks again); refused: on a shelf or in
   *  transfer; decide: its lot is still in a cold store on record -- Clear or Duplicate. */
  async check(bucketId: string): Promise<{ kind: 'ok' } | { kind: 'refused' | 'decide'; message: string }> {
    try {
      const m = (await karenBucketReturnApi.checkEmpty(bucketId)).message;
      if (!m || m.ok !== false) return { kind: 'ok' };
      return { kind: m.decide ? 'decide' : 'refused', message: m.message || `${bucketId} is not empty.` };
    } catch {
      return { kind: 'ok' };
    }
  },

  async resolve(
    bucketId: string,
    action: 'clear' | 'duplicate',
    targetFarm: string | null,
  ): Promise<{ ok: boolean; message: string }> {
    try {
      const res = await karenBucketReturnApi.resolve(bucketId, action, targetFarm);
      const m = res.message;
      if (!m) return { ok: false, message: 'Could not record the decision. Try again.' };
      return { ok: !!m.ok, message: m.message || '' };
    } catch (err) {
      return { ok: false, message: mapAxiosError(err).message };
    }
  },

  async loadFarms(): Promise<Ref[]> {
    return mapRefs((await karenBucketReturnApi.listFarms()).data);
  },

  async loadVehicles(): Promise<Ref[]> {
    return mapRefs((await karenBucketReturnApi.listVehicles()).data);
  },

  async createDispatch(input: {
    farm: string;
    vehicle: string;
    user: string | null;
    buckets: ScannedBucket[];
  }): Promise<DispatchOutcome> {
    const doc: RawBucketReturn = {
      target_farm: input.farm,
      vehicle: input.vehicle || undefined,
      dispatch_datetime: now(),
      status: 'Dispatched',
      dispatched_by: input.user || undefined,
      total_dispatched: input.buckets.length,
      remarks: 'Dispatched via mobile app',
      buckets: input.buckets.map((b) => ({ bucket_id: b.bucketId, scanned_time: b.scannedTime })),
    };
    const res = await karenBucketReturnApi.create(doc);
    if (res.data?.name) {
      return {
        kind: 'success',
        name: res.data.name,
        count: input.buckets.length,
        message: `Dispatched ${input.buckets.length} bucket(s) to ${input.farm} (${res.data.name}).`,
      };
    }
    return { kind: 'error', message: frappeError(res, 'Could not create the dispatch.') };
  },

  /** The open dispatch to `farm` that holds `bucketId`: its bucket codes, and those already received. */
  async findBatch(bucketId: string, farm: string): Promise<BatchOutcome> {
    const list = await karenBucketReturnApi.openBatchesForFarm(farm);
    const target = (list.data ?? []).find((r) => (r.bucket_id || '').toUpperCase() === bucketId.toUpperCase());
    if (!target?.name) {
      return { kind: 'error', message: `${bucketId} is not in any open dispatch to ${farm}.` };
    }
    const docRes = await karenBucketReturnApi.getDoc(target.name);
    const doc = docRes.data;
    if (!doc) return { kind: 'error', message: frappeError(docRes, 'Could not load the dispatch.') };
    const rows = doc.buckets ?? [];
    return {
      kind: 'success',
      batch: {
        name: target.name,
        buckets: rows.map((b) => b.bucket_id || '').filter(Boolean),
        alreadyReceived: rows.filter((b) => b.received).map((b) => b.bucket_id || ''),
      },
    };
  },

  /** Marks the scanned buckets received; the dispatch is Fully Received only when every bucket is. */
  async confirmReceipt(name: string, scanned: string[], user: string | null): Promise<ReceiptOutcome> {
    const docRes = await karenBucketReturnApi.getDoc(name);
    const doc = docRes.data;
    if (!doc) return { kind: 'error', message: frappeError(docRes, 'Could not load the dispatch.') };
    const ts = now();
    const got = new Set(scanned.map((b) => b.toUpperCase()));
    const buckets = (doc.buckets ?? []).map((b) =>
      !b.received && got.has((b.bucket_id || '').toUpperCase())
        ? { ...b, received: 1, received_time: ts, received_by: user || undefined }
        : b,
    );
    const received = buckets.filter((b) => b.received).length;
    const full = received === buckets.length;
    const upRes = await karenBucketReturnApi.update(name, {
      status: full ? 'Fully Received' : 'Partially Received',
      received_scan: scanned[0],
      received_time: ts,
      received_by: user || undefined,
      total_received: received,
      buckets,
    });
    if (upRes.data?.name) {
      return {
        kind: 'success',
        name,
        count: received,
        message: full
          ? `${name} received — ${received} bucket(s).`
          : `${name} received — ${received} of ${buckets.length} bucket(s).`,
      };
    }
    return { kind: 'error', message: frappeError(upRes, 'Could not confirm receipt.') };
  },
};
