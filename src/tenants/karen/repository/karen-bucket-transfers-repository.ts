import {
  karenBucketTransfersApi,
  type RawInTransitBucket,
  type RawInTransitGroup,
  type RawTrolleyArrival,
} from '../api/karen-bucket-transfers-api';

/** A transferred bucket as the UI consumes it. */
export type TransferBucket = {
  bucketId: string;
  variety: string;
  stems: number | null;
  stemLength: string;
  shelf: string;
  shelved: boolean;
  issued: boolean;
  /** At the packhouse: its trolley scanned in (or shelved). */
  arrived: boolean;
};

/** Order-level shelving status → drives the tabs and the incoming/arrived label. */
export type TransferStatus = 'none' | 'progress' | 'ready' | 'issued';

/** An order group of transferred buckets. */
export type TransferGroup = {
  oplName: string;
  orderName: string;
  customer: string;
  farm: string;
  truck: string;
  deliveryDate: string;
  total: number;
  shelvedCount: number;
  issuedCount: number;
  arrivedCount: number;
  status: TransferStatus;
  buckets: TransferBucket[];
  /** Its team's place on the Packhouse Schedule (0 = not scheduled) and the team. */
  schedule: number;
  team: string;
  /** The first order with a bucket still to shelve: shelve it next. */
  shelveNext: boolean;
  /** A Quality B pick list: received in one go, not shelved. */
  qualityB: boolean;
};

export type ReceiveOutcome =
  | { kind: 'ok'; received: number; issued: number; failed: { bucket: string; message: string }[] }
  | { kind: 'error'; message: string };

function serverMessage(raw: { exception?: string; _server_messages?: string }): string {
  try {
    const list = JSON.parse(raw._server_messages ?? '[]') as string[];
    const first = list.length ? (JSON.parse(list[0]) as { message?: string }).message : '';
    if (first) return first.replace(/<[^>]*>/g, '');
  } catch {
    // not JSON: fall through
  }
  return raw.exception?.split(':').slice(1).join(':').trim() || 'Could not receive the buckets.';
}

export type FetchTransfersOutcome =
  | { kind: 'ok'; groups: TransferGroup[] }
  | { kind: 'error'; message: string };

function mapBucket(r: RawInTransitBucket): TransferBucket {
  return {
    bucketId: r.bucket_id ?? '',
    variety: r.variety ?? '',
    stems: typeof r.stems === 'number' ? r.stems : null,
    stemLength: r.stem_length ?? '',
    shelf: r.shelf ?? '',
    shelved: !!r.shelved,
    issued: !!r.issued,
    arrived: !!(r.arrived || r.shelved || r.issued),
  };
}

/** A bucket counts as arrived once shelved, and stays arrived after it is
 *  issued (issuing may clear the shelf). */
function statusOf(buckets: TransferBucket[], shelved: number, issued: number, total: number): TransferStatus {
  const arrived = buckets.length
    ? buckets.filter((b) => b.shelved || b.issued).length
    : Math.max(shelved, issued);
  if (total > 0 && issued >= total) return 'issued';
  if (total > 0 && arrived >= total) return 'ready';
  if (arrived > 0) return 'progress';
  return 'none';
}

function mapGroup(r: RawInTransitGroup): TransferGroup {
  const buckets = (r.buckets ?? []).map(mapBucket);
  const total = typeof r.total === 'number' ? r.total : buckets.length;
  const shelvedCount =
    typeof r.shelved_count === 'number'
      ? r.shelved_count
      : buckets.filter((b) => b.shelved).length;
  const issuedCount =
    typeof r.issued_count === 'number'
      ? r.issued_count
      : buckets.filter((b) => b.issued).length;
  return {
    oplName: r.opl_name ?? '',
    orderName: r.order_name || r.opl_name || '',
    customer: r.customer ?? '',
    farm: r.farm ?? '',
    truck: r.truck ?? '',
    deliveryDate: r.delivery_date ?? '',
    total,
    shelvedCount,
    issuedCount,
    arrivedCount:
      typeof r.arrived_count === 'number' ? r.arrived_count : buckets.filter((b) => b.arrived).length,
    status: statusOf(buckets, shelvedCount, issuedCount, total),
    buckets,
    schedule: Number(r.schedule ?? 0) || 0,
    team: r.team ?? '',
    shelveNext: !!r.shelve_next,
    qualityB: !!r.quality_b,
  };
}

export type TrolleyBucket = {
  bucket: string;
  orders: string[];
  variety: string;
  stemLength: string;
  stems: number;
  arrived: boolean;
  shelved: boolean;
  sequence: number;
  farm: string;
};
export type TrolleyTeam = { team: string; buckets: TrolleyBucket[]; total: number; arrived: number };
export type TrolleyArrival = {
  trolley: string;
  /** The remote farm(s) its buckets came from. */
  farms: string[];
  teams: TrolleyTeam[];
  total: number;
  arrived: number;
  /** 'count': how many were received physically is asked first; 'confirm': all received,
   *  one bucket is scanned to confirm; 'scan': fewer received, each one is scanned;
   *  'done': nothing left to bring in. */
  mode: 'count' | 'confirm' | 'scan' | 'done';
  /** How many QC received physically. */
  counted: number | null;
};
export type ReceivedTrolley = { trolley: string; farms: string[]; total: number; arrived: number; lastScan: string };

export type TrolleyOutcome =
  | ({ kind: 'ok'; message: string; already: boolean; scan: boolean | null; confirm: boolean; submitted: string[] } & Omit<
      TrolleyArrival,
      'mode' | 'counted'
    >)
  | { kind: 'error'; message: string };

function mapTrolley(raw: RawTrolleyArrival, trolleyId: string): TrolleyOutcome {
  const m = raw.message;
  if (!m || !Array.isArray(m.teams)) return { kind: 'error', message: serverMessage(raw) };
  return {
    kind: 'ok',
    trolley: m.trolley ?? trolleyId,
    farms: m.farms ?? [],
    teams: m.teams.map((t) => ({
      team: t.team ?? '',
      total: t.total ?? (t.buckets ?? []).length,
      arrived: t.arrived ?? 0,
      buckets: (t.buckets ?? []).map((b) => ({
        bucket: b.bucket,
        orders: b.orders ?? [],
        variety: b.variety ?? '',
        stemLength: b.stem_length ?? '',
        stems: Number(b.stems ?? 0),
        arrived: !!b.arrived,
        shelved: !!b.shelved,
        sequence: Number(b.sequence ?? 0),
        farm: b.farm ?? '',
      })),
    })),
    total: m.total ?? 0,
    arrived: m.arrived ?? 0,
    already: !!m.already,
    scan: typeof m.scan === 'boolean' ? m.scan : null,
    confirm: !!m.confirm,
    submitted: m.submitted ?? [],
    message: m.message ?? '',
  };
}

export const karenBucketTransfersRepository = {
  async trolleyBuckets(trolleyId: string): Promise<TrolleyOutcome> {
    return mapTrolley(await karenBucketTransfersApi.trolleyBuckets(trolleyId), trolleyId);
  },

  async receivedTrolleys(farm?: string): Promise<ReceivedTrolley[]> {
    const raw = await karenBucketTransfersApi.receivedTrolleys(farm);
    return (raw.message?.trolleys ?? []).map((t) => ({
      trolley: t.trolley,
      farms: t.farms ?? [],
      total: t.total ?? 0,
      arrived: t.arrived ?? 0,
      lastScan: t.last_scan ?? '',
    }));
  },

  async countTrolley(trolleyId: string, count: number, farm?: string, bucket?: string): Promise<TrolleyOutcome> {
    return mapTrolley(await karenBucketTransfersApi.countTrolley(trolleyId, count, farm, bucket), trolleyId);
  },

  async markBucketArrived(trolleyId: string, bucket: string, farm?: string): Promise<TrolleyOutcome> {
    return mapTrolley(await karenBucketTransfersApi.markBucketArrived(trolleyId, bucket, farm), trolleyId);
  },

  async receiveQualityB(oplName: string): Promise<ReceiveOutcome> {
    const raw = await karenBucketTransfersApi.receiveQualityB(oplName);
    const m = raw.message;
    if (m && typeof m.received === 'number') {
      return {
        kind: 'ok',
        received: m.received,
        issued: m.issued ?? 0,
        failed: (m.failed ?? []).map((f) => ({ bucket: f.bucket ?? '', message: f.message ?? '' })),
      };
    }
    return { kind: 'error', message: serverMessage(raw) };
  },

  async fetchInTransit(fromDate: string, toDate: string): Promise<FetchTransfersOutcome> {
    const raw = await karenBucketTransfersApi.getInTransitBuckets(fromDate, toDate);
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return { kind: 'ok', groups: (m.groups ?? []).map(mapGroup) };
    }
    return { kind: 'error', message: m.message ?? 'Failed to load bucket transfers.' };
  },
};
