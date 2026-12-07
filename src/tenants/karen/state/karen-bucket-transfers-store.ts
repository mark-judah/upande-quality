import { create } from 'zustand';
import { addDays, format } from 'date-fns';
import {
  karenBucketTransfersRepository,
  type TransferGroup,
  type TrolleyArrival,
  type ReceivedTrolley,
} from '../repository/karen-bucket-transfers-repository';
import { mapAxiosError } from '@/src/core/api/client';
import { readUserStation } from '@/src/core/tenant/user-station';
import { karenBucketRequestsRepository } from '../repository/karen-bucket-requests-repository';

/** The status tabs, in the order an order moves through them. */
/** The tiles: buckets not shelved, buckets shelved, and today's received trolleys. */
export type TransferTab = 'none' | 'progress' | 'trolleys';

/** Last result per delivery date for this app session, so revisiting a date
 *  (or reopening the screen) shows it at once while a fresh load runs. */
const cache = new Map<string, TransferGroup[]>();

function isoDay(d: Date): string {
  return format(d, 'yyyy-MM-dd');
}

type State = {
  /** Selected delivery date (single day; from == to). Defaults to tomorrow. */
  date: string;
  tab: TransferTab;
  groups: TransferGroup[];
  loading: boolean;
  error: string | null;
  loaded: boolean;

  setTab: (t: TransferTab) => void;
  /** Step the delivery date by ±1 day and reload. */
  stepDate: (deltaDays: number) => Promise<void>;
  load: () => Promise<void>;
  /** The Quality B pick list being received now. */
  receiving: string | null;
  receiveQualityB: (oplName: string) => Promise<{ ok: boolean; message: string }>;
  /** Arrival at the hub: the trolley scanned off the truck, then each of its buckets. */
  trolley: TrolleyArrival | null;
  arriving: boolean;
  /** No trolley open: the scan is a trolley. A trolley open: the scan is one of its buckets. */
  scanArrival: (raw: string) => Promise<{ ok: boolean; message: string; info?: boolean }>;
  closeTrolley: () => void;
  /** How many buckets came off the open trolley: all of them arrive, or scanning starts. */
  submitCount: (count: number) => Promise<{ ok: boolean; message: string }>;
  /** Trolleys received today at this station: closed ones reopen from here. */
  received: ReceivedTrolley[];
  loadReceived: () => Promise<void>;
  reopenTrolley: (trolleyId: string) => Promise<{ ok: boolean; message: string }>;
  reset: () => void;
};

function pick(r: Omit<TrolleyArrival, 'mode' | 'counted'>) {
  return { trolley: r.trolley, farms: r.farms, teams: r.teams, total: r.total, arrived: r.arrived };
}

function withSubmitted(message: string, submitted: string[]): string {
  return submitted.length ? `${message} ${submitted.length} order(s) submitted for packing.` : message;
}

export const useKarenBucketTransfersStore = create<State>((set, get) => ({
  date: isoDay(addDays(new Date(), 1)),
  tab: 'trolleys',
  groups: [],
  loading: false,
  error: null,
  loaded: false,

  setTab: (t) => set({ tab: t }),

  receiving: null,
  receiveQualityB: async (oplName) => {
    if (get().receiving) return { ok: false, message: 'Still receiving the last one.' };
    set({ receiving: oplName });
    try {
      const r = await karenBucketTransfersRepository.receiveQualityB(oplName);
      await get().load();
      if (r.kind !== 'ok') return { ok: false, message: r.message };
      const head = `${r.received} bucket${r.received === 1 ? '' : 's'} received`;
      if (r.failed.length) {
        return {
          ok: false,
          message: `${head}; not issued: ${r.failed.map((f) => `${f.bucket} (${f.message})`).join(', ')}`,
        };
      }
      return { ok: true, message: `${head} and ready to pack.` };
    } catch (err) {
      return { ok: false, message: mapAxiosError(err).message };
    } finally {
      set({ receiving: null });
    }
  },

  trolley: null,
  arriving: false,
  closeTrolley: () => {
    set({ trolley: null });
    get().loadReceived();
  },
  received: [],
  loadReceived: async () => {
    try {
      const station = await readUserStation().catch(() => null);
      set({ received: await karenBucketTransfersRepository.receivedTrolleys(station?.userFarm || undefined) });
    } catch {
      // the list is a convenience: the scan field still works without it
    }
  },
  reopenTrolley: async (trolleyId) => {
    if (get().arriving) return { ok: false, message: 'Still saving the last scan.' };
    set({ arriving: true });
    try {
      const r = await karenBucketTransfersRepository.trolleyBuckets(trolleyId);
      if (r.kind !== 'ok') return { ok: false, message: r.message };
      set({ trolley: { ...pick(r), mode: r.arrived >= r.total ? 'done' : 'count', counted: null } });
      return { ok: true, message: `Trolley ${r.trolley} reopened.` };
    } catch (err) {
      return { ok: false, message: mapAxiosError(err).message };
    } finally {
      set({ arriving: false });
    }
  },
  scanArrival: async (raw) => {
    if (get().arriving) return { ok: false, message: 'Still saving the last scan.' };
    const open = get().trolley;
    if (open && open.mode === 'count') return { ok: false, message: 'Enter how many buckets were received first.' };
    if (open && open.mode === 'done')
      return { ok: false, message: 'Every bucket on this trolley is in. Close it to scan the next trolley.' };
    set({ arriving: true });
    try {
      if (!open) {
        const id = karenBucketRequestsRepository.extractTrolleyIdFromScan(raw);
        if (!id) return { ok: false, message: 'Scan the trolley first.' };
        const r = await karenBucketTransfersRepository.trolleyBuckets(id);
        if (r.kind !== 'ok') return { ok: false, message: r.message };
        const left = r.total - r.arrived;
        set({ trolley: { ...pick(r), mode: left > 0 ? 'count' : 'done', counted: null } });
        return { ok: true, message: `Trolley ${r.trolley}: ${left} bucket(s) loaded to come in.`, info: true };
      }
      const typed = raw.trim();
      const bucket =
        karenBucketRequestsRepository.extractBucketIdFromScan(raw) ??
        (/^[A-Za-z0-9_-]{2,40}$/.test(typed) ? typed.toUpperCase() : null);
      if (!bucket) return { ok: false, message: 'Not a bucket QR code.' };
      const station = await readUserStation().catch(() => null);
      if (open.mode === 'confirm') {
        // All received: this one bucket confirms the trolley, and every bucket on it arrives.
        const c = await karenBucketTransfersRepository.countTrolley(
          open.trolley,
          open.counted ?? 0,
          station?.userFarm || undefined,
          bucket,
        );
        if (c.kind !== 'ok') return { ok: false, message: c.message };
        set({ trolley: { ...pick(c), mode: 'done', counted: open.counted } });
        get().load();
        get().loadReceived();
        return { ok: true, message: withSubmitted(c.message, c.submitted) };
      }
      const r = await karenBucketTransfersRepository.markBucketArrived(
        open.trolley,
        bucket,
        station?.userFarm || undefined,
      );
      if (r.kind !== 'ok') return { ok: false, message: r.message };
      set({ trolley: { ...pick(r), mode: r.arrived >= r.total ? 'done' : 'scan', counted: open.counted } });
      get().load();
      get().loadReceived();
      return { ok: true, message: withSubmitted(r.message, r.submitted), info: r.already };
    } catch (err) {
      return { ok: false, message: mapAxiosError(err).message };
    } finally {
      set({ arriving: false });
    }
  },
  submitCount: async (count) => {
    const open = get().trolley;
    if (!open || get().arriving) return { ok: false, message: 'Scan the trolley first.' };
    set({ arriving: true });
    try {
      const station = await readUserStation().catch(() => null);
      const r = await karenBucketTransfersRepository.countTrolley(open.trolley, count, station?.userFarm || undefined);
      if (r.kind !== 'ok') return { ok: false, message: r.message };
      set({ trolley: { ...pick(r), mode: r.scan ? 'scan' : r.confirm ? 'confirm' : 'done', counted: count } });
      return { ok: true, message: r.message };
    } catch (err) {
      return { ok: false, message: mapAxiosError(err).message };
    } finally {
      set({ arriving: false });
    }
  },

  stepDate: async (deltaDays) => {
    const next = isoDay(addDays(new Date(get().date + 'T00:00:00'), deltaDays));
    // Never show the previous day's orders under the new date.
    const cached = cache.get(next);
    set({ date: next, groups: cached ?? [], loaded: !!cached, error: null });
    await get().load();
  },

  load: async () => {
    const day = get().date;
    const cached = cache.get(day);
    if (cached && get().groups.length === 0) set({ groups: cached, loaded: true });
    set({ loading: true, error: null });
    try {
      const outcome = await karenBucketTransfersRepository.fetchInTransit(day, day);
      // Ignore a reply for a date the user has already stepped away from.
      if (get().date !== day) return;
      if (outcome.kind === 'ok') {
        cache.set(day, outcome.groups);
        set({ groups: outcome.groups, loading: false, loaded: true });
      } else {
        set({ loading: false, error: outcome.message, loaded: true });
      }
    } catch (err) {
      if (get().date !== day) return;
      set({ loading: false, error: mapAxiosError(err).message, loaded: true });
    }
  },

  reset: () =>
    set({
      date: isoDay(addDays(new Date(), 1)),
      tab: 'trolleys',
      groups: [],
      loading: false,
      error: null,
      loaded: false,
    }),
}));

export type { TransferGroup };
