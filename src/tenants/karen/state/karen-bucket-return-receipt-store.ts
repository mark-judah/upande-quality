import { create } from 'zustand';
import {
  karenBucketReturnRepository,
  type ReceiptBatch,
  type ReceiptOutcome,
} from '../repository/karen-bucket-return-repository';
import { useAuthStore } from '@/src/core/auth/store';
import { mapAxiosError } from '@/src/core/api/client';

type ScanResult = { ok: boolean; message: string };

type State = {
  busy: boolean;
  /** The dispatch being received, and the buckets scanned off the truck so far. */
  batch: ReceiptBatch | null;
  scanned: string[];
  received: { name: string; count: number; total: number }[];
  scan: (raw: string, farm: string) => Promise<ScanResult>;
  confirm: () => Promise<ReceiptOutcome>;
  cancel: () => void;
  reset: () => void;
};

const up = (s: string) => s.toUpperCase();

export const useKarenBucketReturnReceiptStore = create<State>((set, get) => ({
  busy: false,
  batch: null,
  scanned: [],
  received: [],

  scan: async (raw, farm) => {
    const id = karenBucketReturnRepository.extractBucketIdFromScan(raw);
    if (!id) return { ok: false, message: 'Please scan a valid bucket QR code.' };
    const { batch, scanned } = get();
    if (batch) {
      const code = batch.buckets.find((b) => up(b) === up(id));
      if (!code) return { ok: false, message: `${id} is not in ${batch.name}.` };
      if (scanned.some((b) => up(b) === up(id)) || batch.alreadyReceived.some((b) => up(b) === up(id))) {
        return { ok: false, message: `${id} already scanned.` };
      }
      set({ scanned: [...scanned, code] });
      return { ok: true, message: '' };
    }
    set({ busy: true });
    try {
      const o = await karenBucketReturnRepository.findBatch(id, farm);
      if (o.kind === 'error') {
        set({ busy: false });
        return { ok: false, message: o.message };
      }
      const code = o.batch.buckets.find((b) => up(b) === up(id)) || id;
      if (o.batch.alreadyReceived.some((b) => up(b) === up(id))) {
        set({ busy: false, batch: o.batch, scanned: [] });
        return { ok: false, message: `${id} already received.` };
      }
      set({ busy: false, batch: o.batch, scanned: [code] });
      return { ok: true, message: '' };
    } catch (err) {
      set({ busy: false });
      return { ok: false, message: mapAxiosError(err).message };
    }
  },

  confirm: async () => {
    const { batch, scanned } = get();
    if (!batch || !scanned.length) return { kind: 'error', message: 'Scan the buckets first.' };
    set({ busy: true });
    try {
      const o = await karenBucketReturnRepository.confirmReceipt(batch.name, scanned, useAuthStore.getState().email);
      set((s) => ({
        busy: false,
        batch: o.kind === 'success' ? null : s.batch,
        scanned: o.kind === 'success' ? [] : s.scanned,
        received:
          o.kind === 'success'
            ? [{ name: o.name, count: o.count, total: batch.buckets.length }, ...s.received]
            : s.received,
      }));
      return o;
    } catch (err) {
      set({ busy: false });
      return { kind: 'error', message: mapAxiosError(err).message };
    }
  },

  cancel: () => set({ batch: null, scanned: [] }),

  reset: () => set({ busy: false, batch: null, scanned: [], received: [] }),
}));
