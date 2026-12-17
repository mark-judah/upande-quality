import { displayName } from '@/src/core/auth/roles-api';
import type {
  BoxBucketTrace,
  BucketJourney,
  BucketJourneys,
  BoxTraceability,
  BucketAllocationSnapshot,
  BunchInfo,
  JourneyStage,
  RoseType,
  SessionBunch,
  ShelfTraceability,
  StageName,
  TraceabilityQuery,
  TraceabilityRepository,
  TraceabilitySnapshot,
  TraceabilityStatus,
  WhoKind,
} from '@/src/core/features/traceability/types';
import {
  karenTraceabilityApi,
  type RawAllocation,
  type RawBucketJourney,
  type RawBoxTraceability,
  type RawBunchInfo,
  type RawJourneyStage,
  type RawSessionBunch,
  type RawShelfTraceability,
  type RawTraceabilitySnapshot,
} from '../api/karen-traceability-api';

const VALID_STATUSES: TraceabilityStatus[] = [
  'Harvested', 'Graded', 'Received', 'On Shelf', 'Pending Issue', 'Issued',
];
const VALID_STAGES: StageName[] = [
  'Harvest', 'Grading', 'Receiving', 'Quarantine Rejects', 'Shelving', 'Allocation', 'Issued',
  'Awaiting transfer', 'Not found at farm', 'Left remote shelf', 'On trolley', 'Loaded on truck', 'In transit', 'Off the truck',
  'Shelved at sales farm', 'Stock moved', 'Load refused', 'Left the farm', 'Arrived at packhouse',
  'Shelving farm corrected', 'Shelving refused', 'Shelved at remote farm', 'Removed from wrong shelf', 'Ready for packing',
];

/** A remote transfer's events as journey stages (newest transfer last, events in order). */
function transferStages(raw: RawTraceabilitySnapshot): JourneyStage[] {
  const out: JourneyStage[] = [];
  for (const tr of [...(raw.remote_transfers ?? [])].reverse()) {
    for (const e of tr.events ?? []) {
      out.push(
        toStage({
          stage: e.stage,
          doc: e.trip || tr.opl || '',
          date: (e.datetime || '').split(' ')[0],
          datetime: e.datetime || '',
          variety: tr.variety || '',
          user: displayName(e.user || ''),
          detail: e.detail || '',
        }),
      );
    }
  }
  return out;
}

/** Remote transfer stages go right after Allocation (before Issued). */
function withTransfers(stages: JourneyStage[], transfers: JourneyStage[]): JourneyStage[] {
  if (!transfers.length) return stages;
  const at = stages.findIndex((st) => st.stage === 'Issued');
  return at < 0 ? [...stages, ...transfers] : [...stages.slice(0, at), ...transfers, ...stages.slice(at)];
}
const VALID_WHO_KIND: WhoKind[] = ['payroll', 'user', ''];

function toStatus(raw: string | undefined): TraceabilityStatus {
  return VALID_STATUSES.includes(raw as TraceabilityStatus)
    ? (raw as TraceabilityStatus)
    : 'Harvested';
}

function toStage(raw: RawJourneyStage): JourneyStage {
  const stage: StageName = VALID_STAGES.includes(raw.stage as StageName)
    ? (raw.stage as StageName)
    : 'Harvest';
  const whoKind: WhoKind = VALID_WHO_KIND.includes(raw.who_kind as WhoKind)
    ? (raw.who_kind as WhoKind)
    : '';
  return {
    stage,
    doc: String(raw.doc ?? ''),
    date: String(raw.date ?? ''),
    datetime: String(raw.datetime ?? ''),
    variety: String(raw.variety ?? ''),
    stemLength: String(raw.stem_length ?? ''),
    qty: raw.qty ?? null,
    who: displayName(String(raw.who ?? '')),
    whoKind,
    user: displayName(String(raw.user ?? '')),
    detail: String(raw.detail ?? ''),
    harvestTime: String(raw.harvest_time ?? ''),
    cutStage: String(raw.cut_stage ?? ''),
    receivingTime: String(raw.receiving_time ?? ''),
    shelvingTime: String(raw.shelving_time ?? ''),
  };
}

function toBunchInfo(raw: RawBunchInfo | null | undefined): BunchInfo | null {
  if (!raw) return null;
  return {
    bunchId: String(raw.bunch_id ?? ''),
    variety: String(raw.variety ?? ''),
    stemLength: String(raw.stem_length ?? ''),
    bunchSize: String(raw.bunch_size ?? ''),
    farm: String(raw.farm ?? ''),
  };
}

function toAllocation(raw: RawAllocation | null | undefined): BucketAllocationSnapshot | null {
  if (!raw) return null;
  return {
    exists: raw.exists === true,
    variety: String(raw.variety ?? ''),
    stemLength: String(raw.stem_length ?? ''),
    shelfLocation: String(raw.shelf_location ?? ''),
    shelfFarm: String(raw.shelf_farm ?? ''),
    totalQuantity: Number(raw.total_quantity ?? 0),
    allocatedQuantity: Number(raw.allocated_quantity ?? 0),
    availableQuantity: Number(raw.available_quantity ?? 0),
    isAllocated: raw.is_allocated === true,
    fullyAllocated: raw.fully_allocated === true,
    harvestDate: String(raw.harvest_date ?? ''),
  };
}

function toSessionBunch(raw: RawSessionBunch): SessionBunch {
  return {
    bunchId: String(raw.bunch_id ?? ''),
    variety: String(raw.variety ?? ''),
    stemLength: String(raw.stem_length ?? ''),
    bunchSize: String(raw.bunch_size ?? ''),
    gradingSe: String(raw.grading_se ?? ''),
    gradingStemLength: String(raw.grading_stem_length ?? ''),
    gradedBy: String(raw.graded_by ?? ''),
    issuedOpl: String(raw.issued_opl ?? ''),
  };
}

function toSnapshot(raw: RawTraceabilitySnapshot, query: TraceabilityQuery): TraceabilitySnapshot {
  if (raw.error) throw new Error(raw.error);
  const kind: 'bucket' | 'bunch' = raw.kind === 'bunch' ? 'bunch' : 'bucket';
  const roseType: RoseType = raw.rose_type === 'Spray Roses' ? 'Spray Roses' : 'Standards';
  return {
    kind,
    roseType,
    bucketId: String(raw.bucket_id ?? (query.kind === 'bucket' ? query.id : '')),
    bunchId: String(raw.bunch_id ?? (query.kind === 'bunch' ? query.id : '')),
    status: toStatus(raw.status),
    variety: raw.variety || '—',
    farm: raw.farm || '—',
    greenhouse: raw.greenhouse || '—',
    stemLength: raw.stem_length || '—',
    numberOfStems: raw.number_of_stems ?? null,
    contents: (raw.contents ?? []).map((c) => ({
      variety: String(c.variety ?? ''),
      stemLength: String(c.stem_length ?? ''),
      stems: Math.round(Number(c.stems ?? 0)),
    })),
    date: raw.date || null,
    batchNo: raw.batch_no || '',
    sessionSize: raw.session_size ?? 0,
    bunchInfo: toBunchInfo(raw.bunch_info),
    bunches: (raw.bunches ?? []).map(toSessionBunch),
    stages: withTransfers((raw.stages ?? []).map(toStage), transferStages(raw)),
    warnings: raw.warnings ?? [],
    allocation: toAllocation(raw.allocation),
    currentShelf: raw.current_shelf || '',
    currentShelfFarm: raw.current_shelf_farm || '',
    lastShelf: raw.last_shelf || '',
  };
}

function toBoxSnapshot(raw: RawBoxTraceability, query: TraceabilityQuery): TraceabilitySnapshot {
  if (raw.error) throw new Error(raw.error);
  const b = raw.box ?? {};
  const buckets: BoxBucketTrace[] = (raw.buckets ?? []).map((r) => ({
    bucket: String(r.bucket ?? ''),
    variety: String(r.variety ?? ''),
    stemLength: String(r.stem_length ?? ''),
    harvest: r.harvest
      ? {
          greenhouse: String(r.harvest.greenhouse ?? ''),
          farm: String(r.harvest.farm ?? ''),
          harvester: String(r.harvest.harvester ?? ''),
          cutStage: String(r.harvest.cut_stage ?? ''),
          date: String(r.harvest.date ?? ''),
          time: String(r.harvest.time ?? ''),
        }
      : null,
    receiving: r.receiving
      ? {
          warehouse: String(r.receiving.warehouse ?? ''),
          date: String(r.receiving.date ?? ''),
          time: String(r.receiving.time ?? ''),
        }
      : null,
    grading: r.grading
      ? {
          gradedBy: String(r.grading.graded_by ?? ''),
          stemLength: String(r.grading.stem_length ?? ''),
          bunchId: String(r.grading.bunch_id ?? ''),
          date: String(r.grading.date ?? ''),
        }
      : null,
    shelving: r.shelving
      ? {
          shelf: String(r.shelving.shelf ?? ''),
          greenhouse: String(r.shelving.greenhouse ?? ''),
          date: String(r.shelving.date ?? ''),
          shelvedBy: String(r.shelving.shelved_by ?? ''),
        }
      : null,
    picked: r.picked
      ? {
          forBox: String(r.picked.for_box ?? ''),
          date: String(r.picked.date ?? ''),
          pickedBy: String(r.picked.picked_by ?? ''),
        }
      : null,
  }));
  const dp = raw.dispatch ?? {};
  const box: BoxTraceability = {
    boxLabel: String(b.box_label ?? (query.kind === 'box' ? query.id : '')),
    boxNumber: String(b.box_number ?? ''),
    boxTotalCount: String(b.box_total_count ?? ''),
    orderPickList: String(b.order_pick_list ?? ''),
    orderName: String(b.order_name ?? ''),
    customer: String(b.customer ?? ''),
    length: String(b.length ?? ''),
    packRate: String(b.pack_rate ?? ''),
    farm: String(b.farm ?? ''),
    packedOn: String(b.packed_on ?? ''),
    packedBy: String(b.packed_by ?? ''),
    exactBuckets: Number(b.exact_buckets ?? 0) === 1,
    buckets,
    dispatch: {
      salesOrder: String(dp.sales_order ?? ''),
      orderName: String(dp.order_name ?? ''),
      customer: String(dp.customer ?? ''),
      consignee: String(dp.consignee ?? ''),
      deliveryPoint: String(dp.delivery_point ?? ''),
      freightAgent: String(dp.freight_agent ?? ''),
      truck: String(dp.truck ?? ''),
      deliveryNote: String(dp.delivery_note ?? ''),
      delivered: Number(dp.delivered ?? 0) === 1,
      date: String(dp.date ?? ''),
    },
  };
  return {
    kind: 'box',
    roseType: 'Standards',
    bucketId: '',
    bunchId: '',
    status: 'Harvested',
    variety: box.buckets[0]?.variety || '—',
    farm: box.farm || '—',
    greenhouse: '—',
    stemLength: box.length || '—',
    numberOfStems: null,
    date: null,
    batchNo: '',
    sessionSize: 0,
    bunchInfo: null,
    bunches: [],
    stages: [],
    warnings: [],
    allocation: null,
    box,
  };
}

function toShelfSnapshot(raw: RawShelfTraceability): TraceabilitySnapshot {
  if (raw.status !== 'success') throw new Error(raw.message || 'Shelf not found.');
  const shelf: ShelfTraceability = {
    shelf: String(raw.shelf ?? ''),
    farm: String(raw.farm ?? ''),
    capacity: Number(raw.capacity) || 2,
    buckets: Number(raw.buckets) || 0,
    onShelf: (raw.on_shelf ?? []).map((b) => ({
      shelfItem: String(b.shelf_item ?? ''),
      bucketId: String(b.bucket_id ?? ''),
      variety: String(b.variety ?? ''),
      stemLength: String(b.stem_length ?? ''),
      stems: Number(b.stems) || 0,
      greenhouse: String(b.greenhouse ?? ''),
      shelvedOn: String(b.shelved_on ?? ''),
      harvestDate: String(b.harvest_date ?? ''),
      ageDays: typeof b.age_days === 'number' ? b.age_days : null,
      user: String(b.user ?? ''),
      orders: (b.orders ?? []).map((o) => ({
        order: String(o.order ?? ''),
        salesOrder: String(o.sales_order ?? ''),
        stems: Number(o.stems) || 0,
      })),
    })),
    history: (raw.history ?? []).map((h) => ({
      bucketId: String(h.bucket_id ?? ''),
      variety: String(h.variety ?? ''),
      stemLength: String(h.stem_length ?? ''),
      stems: Number(h.stems) || 0,
      reason: String(h.reason ?? ''),
      shelvedOn: String(h.shelved_on ?? ''),
      removedOn: String(h.removed_on ?? ''),
      user: String(h.user ?? ''),
    })),
  };
  return {
    kind: 'shelf',
    roseType: 'Standards',
    bucketId: '',
    bunchId: '',
    status: 'On Shelf',
    variety: '—',
    farm: shelf.farm || '—',
    greenhouse: '—',
    stemLength: '—',
    numberOfStems: null,
    date: null,
    batchNo: '',
    sessionSize: 0,
    bunchInfo: null,
    bunches: [],
    stages: [],
    warnings: [],
    allocation: null,
    shelf,
  };
}

function toJourney(raw: RawBucketJourney): BucketJourney {
  return {
    number: Number(raw.number) || 0,
    state: String(raw.stage?.label ?? raw.state ?? ''),
    stateDetail: String(raw.stage?.detail ?? ''),
    tone: String(raw.stage?.tone ?? raw.tone ?? ''),
    variety: String(raw.variety ?? ''),
    stemLength: String(raw.stem_length ?? ''),
    farm: String(raw.farm ?? ''),
    stems: Number(raw.stems) || 0,
    startDate: String(raw.start_date ?? ''),
    endDate: String(raw.end_date ?? ''),
    steps: (raw.steps ?? []).map((st) => ({
      t: String(st.t ?? ''),
      title: String(st.title ?? ''),
      where: String(st.where ?? ''),
      who: String(st.who ?? ''),
      line: String(st.line ?? ''),
      tone: String(st.tone ?? ''),
    })),
  };
}

/** The current journey and up to 5 before it; null when the server has none (or can't say). */
async function bucketJourneys(bucketId: string): Promise<BucketJourneys | null> {
  if (!bucketId) return null;
  try {
    const raw = await karenTraceabilityApi.journeys(bucketId, 6);
    const list = (raw.journeys ?? []).map(toJourney);
    if (!raw.success || !list.length) return null;
    const current = list[list.length - 1];
    return {
      total: Number(raw.bucket?.journeys) || list.length,
      current,
      earlier: list.slice(0, -1).reverse().slice(0, 5),
    };
  } catch {
    return null;
  }
}

export const karenTraceabilityRepository: TraceabilityRepository = {
  async clearShelfItem(shelfItem: string): Promise<{ ok: boolean; message: string }> {
    const out = await karenTraceabilityApi.clearShelfItem(shelfItem);
    return { ok: out.status === 'success', message: out.message || '' };
  },

  async lookup(query: TraceabilityQuery): Promise<TraceabilitySnapshot> {
    if (query.kind === 'shelf') {
      return toShelfSnapshot(await karenTraceabilityApi.shelf(query.id));
    }
    if (query.kind === 'box') {
      const res = await karenTraceabilityApi.lookupBox(query.id);
      const raw = res.message ?? res.data ?? {};
      return toBoxSnapshot(raw, query);
    }
    const payload = query.kind === 'bucket' ? { bucket_id: query.id } : { bunch_id: query.id };
    const res = await karenTraceabilityApi.lookup(payload);
    const raw = res.data ?? res.message ?? {};
    const snapshot = toSnapshot(raw, query);
    if (!snapshot.bucketId) return snapshot;
    return { ...snapshot, journeys: await bucketJourneys(snapshot.bucketId) };
  },
};
