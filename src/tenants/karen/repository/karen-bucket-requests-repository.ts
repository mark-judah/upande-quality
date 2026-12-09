import {
  karenBucketRequestsApi,
  type RawAllocationItem,
  type RawSavedTrolley,
  type RawSavedTrolleyBucket,
  type RawPlannedTrip,
  type RawPlannedTripOrder,
  type RawPlannedTripStop,
  type RawReplacementCandidate,
  type RawCloseTripStopMessage,
} from '../api/karen-bucket-requests-api';
import { activeFarm } from '../offline/bucket-requests-db';

/** Pick-list row as the UI consumes it (snake_case → camelCase, with a stable
 *  per-row key). */
export type AllocationItem = {
  bucketId: string;
  variety: string;
  varietyLabel: string;
  shelfLocation: string;
  /** Remote farm the bucket is transferred from. */
  farm: string;
  /** Sales farm the order's buckets go to. */
  salesFarm: string;
  stemLength: string;
  qty: number;
  uom: string;
  oplName: string;
  customer: string;
  consignee: string;
  orderName: string;
  harvestDate: string;
  harvestTime: string;
  /** Date the buckets were allocated (OPL creation date). */
  allocatedDate: string;
  /** Sales Order delivery date (YYYY-MM-DD). */
  deliveryDate: string;
  salesOrder: string;
  pickListItemId: string;
  /** A quality-issue replacement found during packing: load it first. */
  asap: boolean;
  /** Already on a trolley on the server (this phone or another one); undefined from
   *  servers that don't send it. */
  onTrolley?: boolean;
  /** On a truck trip planned to this farm; false = waiting here, not loadable yet. */
  scheduled: boolean;
  /** The variety's colour (hex) from the Variety Tree; '' when none is set. */
  varietyColor: string;
};

export type SavedTrolleyBucket = {
  bucketId: string;
  variety: string;
  varietyLabel: string;
  shelfLocation: string;
  stemLength: string;
  qty: number;
  uom: string;
  oplName: string;
  truck: string;
};

export type SavedTrolley = {
  trolleyId: string;
  truckId: string;
  buckets: SavedTrolleyBucket[];
};

/** One order-portion from this farm on a planned trip (UI shape). */
export type PlannedTripOrder = {
  deliveryDate: string;
  opl: string;
  orderName: string;
  customer: string;
  farm: string;
  varieties: string;
  buckets: number;
  stems: number;
  /** This order's own progress at the farm, on this trip: the buckets that count on it
   *  (an order split over two runs fills the earlier run first). */
  total: number;
  trolley: number;
  loaded: number;
  transit: number;
  shelved: number;
  /** Buckets of it travelling with another order on this trip (one bucket several orders
   *  share): listed under both, counted once. Absent from an older server, whose `total`
   *  is the order's whole portion at the farm on every trip. */
  riding?: number;
  /** Its buckets on this trip, as the dashboard and the packhouse app count them. */
  onTrip?: number;
};

export type StopStatus = 'waiting' | 'loading' | 'ready' | 'transit' | 'done';

/** One stop on a trip's route with its live loading status (UI shape). */
export type PlannedTripStop = {
  farm: string;
  stop: number;
  isYou: boolean;
  planned: number;
  /** The stop's buckets on this trip, as the dashboard and the packhouse app count them. */
  buckets?: number;
  total: number;
  awaiting: number;
  /** Only on a trolley at the farm (staging). */
  trolley: number;
  loaded: number;
  transit: number;
  shelved: number;
  doneCount: number;
  /** Every bucket planned here is on the truck, by the server's send rule (absent on an older server). */
  ready?: boolean;
  status: StopStatus;
  /** true = first stop still holding up the run. */
  delaying: boolean;
};

/** An upcoming planned trip coming to collect from this farm (UI shape). */
/** Why a requested bucket is being replaced (Bucket Replacement.reason). */
export type ReplaceReason = 'Missing' | 'Damaged' | 'Wrong variety' | 'Issued offline' | 'Other';
/** Wrong variety: what the replaced bucket really holds — its record is corrected. */
export type ReplaceCorrection = { variety?: string; stemLength?: string };
/** Where a requested bucket was issued ("Issued offline"): the lines (OPL teams) it
 *  went to, and whether one is this order's own line (then: mark issued, no replace). */
export type BucketIssueInfo = {
  kind: 'ok';
  line: string;
  thisIssued: boolean;
  sameLine: boolean;
  issuedTo: { opl: string; orderName: string; team: string; sameLine: boolean }[];
};

/** Reasons offered in the replace modal ('Other' stays a valid type for older records). */
export const REPLACE_REASONS: ReplaceReason[] = ['Missing', 'Damaged', 'Wrong variety', 'Issued offline'];

export type PlannedTrip = {
  tripId: string;
  vehicle: string;
  /** Sales farm the trip delivers to. */
  salesFarm: string;
  tripDate: string;
  status: string;
  /** true once confirmed (Scheduled) — the plan is locked and actionable. */
  confirmed: boolean;
  /** true = some of the trip's buckets are already on the truck / delivered. */
  inTransit: boolean;
  yourStop: number;
  totalStops: number;
  farmBuckets: number;
  tripBuckets: number;
  capacity: number;
  stops: PlannedTripStop[];
  orders: PlannedTripOrder[];
  /** Run of the truck's route (one trip per run: packhouse → farms → packhouse); 0 = none. */
  run: number;
  runs: number;
  runChain: string;
  window: string;
  /** When the trip was planned, and when it was scheduled ('' = not yet). */
  createdAt: string;
  scheduledAt: string;
  /** The truck is loading this run now (else it waits for run `afterRun` to come back). */
  current: boolean;
  afterRun: number;
  /** This farm's stop is closed — the truck has left it. */
  yourStopClosed: boolean;
  loadedBuckets: number;
};

/** A trip the truck has left this farm on (stop closed, dispatched or received). */
export type CompletedTrip = {
  tripId: string;
  vehicle: string;
  salesFarm: string;
  tripDate: string;
  status: string;
  run: number;
  runs: number;
  runChain: string;
  leftAt: string;
  planned: number;
  loaded: number;
  leftBehind: number;
  /** Open trips that now carry what this one left behind. */
  carriedTo: string[];
  /** Still on its run: the stop itself can reopen (else the rest goes to the next run). */
  stopReopenable: boolean;
  /** At the hub: stamped arrived, or any bucket it carried shelved there. */
  arrived: boolean;
  orders: { opl: string; deliveryDate: string; orderName: string; customer: string; varieties: string; buckets: number; loaded: number }[];
};

/** A dispatched trip at the transfer hub: whether the truck is confirmed there and how
 *  many of the buckets it carried are shelved (whole trip, and this farm's). */
export type TripArrival = {
  tripId: string;
  hub: string;
  tripStatus: string;
  arrivedAt: string;
  receivedAt: string;
  total: number;
  shelved: number;
  /** Buckets still on the truck — not shelved at the hub yet. */
  waiting: string[];
  farmTotal: number;
  farmShelved: number;
  /** Every bucket on the trip with its order's delivery date (for the date filter). */
  buckets: { bucket: string; opl: string; shelved: boolean; offTruck: boolean; deliveryDate: string }[];
};

/** A dispatched trip from this farm and each bucket it carried: shelved at the hub yet? */
export type ShelvedTrip = {
  tripId: string;
  vehicle: string;
  salesFarm: string;
  status: string;
  tripDate: string;
  dispatchedAt: string;
  arrivedAt: string;
  receivedAt: string;
  total: number;
  shelved: number;
  buckets: {
    bucketId: string;
    opl: string;
    variety: string;
    stemLength: string;
    stems: number;
    varietyColor: string;
    orderName: string;
    customer: string;
    shelved: boolean;
    shelf: string;
    shelvedAt: string;
  }[];
};

export type FetchAllocationsOutcome =
  | { kind: 'ok'; items: AllocationItem[]; vehicles: string[] }
  | { kind: 'error'; message: string };

export type FetchPlannedTripsOutcome =
  | {
      kind: 'ok';
      trips: PlannedTrip[];
      schedules: OplSchedule[];
      oplStates: Record<string, OplServerState>;
      /** Device orders the server still has rows for at this farm; null when it didn't say. */
      known: string[] | null;
      /** Production Settings lists orders not on a trip yet (greyed); true when not said. */
      showUnscheduled: boolean;
      /** Production Settings lists a trip's buckets per order instead of per variety. */
      groupByOrder: boolean;
      /** Production Settings lists the orders under their packing team. */
      groupByTeam: boolean;
      /** No grouping ticked in Production Settings: one plain list of the buckets. */
      groupFlat: boolean;
    }
  | { kind: 'error'; message: string };

/** An order's Packhouse Schedule slot (team + position in that team's run). */
/** Where an order's buckets from this farm are on the server. */
export type OplServerState = 'waiting' | 'loaded' | 'transit' | 'arrived';

/** A shelved bucket that can stand in for a missing requested one. */
export type ReplacementCandidate = {
  bucketId: string;
  shelf: string;
  variety: string;
  stemLength: string;
  availableQty: number | null;
  harvestDate: string;
};

/** A bucket reported not found: the shelf the system put it on, scanned, and the uploaded photo of it. */
/** The shelf scanned and its photo: `photo` once uploaded, `photoUri` while it is only on the phone (taken offline). */
export type NotFoundReport = { shelf: string; photo: string; photoUri?: string };

/** `qualityB`: a Quality B order -- no truck is planned for it; the farm loads it onto the truck that collects it. */
export type OplSchedule = { oplName: string; team: string; sequence: number; scheduled: boolean; qualityB?: boolean };

export type SaveTrolleyOutcome =
  | { kind: 'ok'; message: string }
  | { kind: 'error'; message: string };

/** The truck is under its minimum load: the numbers the server sent back. */
export type BelowMinimum = { loaded: number; capacity: number; needed: number; pct: number; message: string };

export type CloseTripStopOutcome =
  | { kind: 'ok'; message: string }
  | { kind: 'below_minimum'; message: string; belowMinimum: BelowMinimum }
  | { kind: 'error'; message: string };

/** closeTripStop's body. Resending after `below_minimum` keeps name, farm and complete and
 *  adds the reason. */
export function closeTripStopPayload(args: {
  tripId: string;
  farm: string;
  reason?: string;
  complete?: boolean;
  sendShort?: boolean;
}): {
  name: string;
  farm: string;
  complete?: number;
  reason?: string;
  send_short?: number;
} {
  const reason = args.reason?.trim();
  return {
    name: args.tripId,
    farm: args.farm,
    // Sent as complete: the server refuses it unless every bucket planned here is on.
    ...(args.complete ? { complete: 1 } : {}),
    ...(reason ? { reason } : {}),
    // Confirmed: send the truck though it is under its minimum load.
    ...(args.sendShort ? { send_short: 1 } : {}),
  };
}

export function closeTripStopOutcome(m: RawCloseTripStopMessage | undefined): CloseTripStopOutcome {
  const msg = m ?? {};
  if (msg.status === 'success') {
    const where = msg.trip_status === 'Dispatched' ? `dispatched to ${msg.heading_to || 'the packhouse'}` : `heading to ${msg.heading_to}`;
    return { kind: 'ok', message: `Stop closed — truck ${where}${msg.left_behind ? ` · ${msg.left_behind} left for the next trip` : ''}.` };
  }
  if (msg.reason === 'below_minimum') {
    const message = msg.message || 'The truck is below its minimum load.';
    return {
      kind: 'below_minimum',
      message,
      belowMinimum: { loaded: num(msg.loaded), capacity: num(msg.capacity), needed: num(msg.needed), pct: num(msg.pct), message },
    };
  }
  // `incomplete` and every other refusal: the server's message.
  return { kind: 'error', message: msg.message ?? 'Could not close the stop.' };
}

export type LoadSavedOutcome =
  | { kind: 'ok'; trolleys: SavedTrolley[] }
  | { kind: 'error'; message: string };

export type DeleteTrolleysOutcome =
  | { kind: 'ok'; clearedCount: number; skippedLoaded: string[] }
  | { kind: 'error'; message: string };

function mapItem(r: RawAllocationItem): AllocationItem {
  // A remote bucket is requested whole: the whole bucket's stems, not the order's share of it.
  const whole = typeof r.bucket_stems === 'number' && r.bucket_stems > 0 ? r.bucket_stems : null;
  return {
    bucketId: r.bucket_id ?? '',
    variety: r.item_code ?? '',
    varietyLabel: r.item_name || r.item_code || '',
    shelfLocation: r.shelf_location ?? '',
    stemLength: r.stem_length ?? '',
    qty: whole ?? (typeof r.qty === 'number' ? r.qty : Number(r.qty ?? 0) || 0),
    uom: whole != null ? 'Stems' : r.uom ?? '',
    oplName: r.opl_name ?? '',
    salesFarm: r.sales_farm ?? '',
    customer: r.customer ?? '',
    consignee: r.consignee ?? '',
    orderName: r.order_name ?? '',
    harvestDate: r.harvest_date ?? '',
    harvestTime: r.harvest_time ?? '',
    allocatedDate: r.allocated_date ?? '',
    deliveryDate: r.delivery_date ?? '',
    salesOrder: r.sales_order ?? '',
    pickListItemId: r.pick_list_item_id ?? '',
    farm: r.farm || (r.warehouse ?? '').split(' ')[0] || '',
    asap: r.priority === 'ASAP',
    onTrolley: r.loaded_in_trolley == null ? undefined : Number(r.loaded_in_trolley) === 1,
    varietyColor: r.variety_color || '',
    scheduled: r.scheduled == null ? true : Number(r.scheduled) !== 0,
  };
}

function num(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0) || 0;
}

function mapPlannedTripOrder(r: RawPlannedTripOrder): PlannedTripOrder {
  return {
    deliveryDate: r.delivery_date ?? '',
    opl: r.opl ?? '',
    orderName: r.order_name || r.opl || '',
    customer: r.customer ?? '',
    farm: r.farm ?? '',
    varieties: r.varieties ?? '',
    buckets: num(r.buckets),
    stems: num(r.stems),
    total: num(r.total),
    trolley: num(r.trolley),
    loaded: num(r.loaded),
    transit: num(r.transit),
    shelved: num(r.shelved),
    ...(r.riding == null ? {} : { riding: num(r.riding) }),
    ...(r.on_trip == null ? {} : { onTrip: num(r.on_trip) }),
  };
}

const STOP_STATUSES: StopStatus[] = ['waiting', 'loading', 'ready', 'transit', 'done'];
function asStopStatus(v: string | undefined): StopStatus {
  return STOP_STATUSES.includes(v as StopStatus) ? (v as StopStatus) : 'waiting';
}

function mapPlannedTripStop(r: RawPlannedTripStop): PlannedTripStop {
  return {
    farm: r.farm ?? '',
    stop: num(r.stop),
    isYou: !!r.is_you,
    planned: num(r.planned),
    ...(r.buckets == null ? {} : { buckets: num(r.buckets) }),
    total: num(r.total),
    awaiting: num(r.awaiting),
    trolley: num(r.trolley),
    loaded: num(r.loaded),
    transit: num(r.transit),
    shelved: num(r.shelved),
    doneCount: num(r.done_count),
    ...(r.ready == null ? {} : { ready: !!r.ready }),
    status: asStopStatus(r.status),
    delaying: !!r.delaying,
  };
}

function mapPlannedTrip(r: RawPlannedTrip): PlannedTrip {
  return {
    tripId: r.trip ?? '',
    vehicle: r.vehicle ?? '',
    salesFarm: r.sales_farm ?? '',
    tripDate: r.trip_date ?? '',
    status: r.status ?? 'Draft',
    confirmed: r.status === 'Scheduled',
    inTransit: !!r.in_transit,
    yourStop: num(r.your_stop),
    totalStops: num(r.total_stops),
    farmBuckets: num(r.farm_buckets),
    tripBuckets: num(r.trip_buckets),
    capacity: num(r.capacity),
    stops: (r.stops ?? []).map(mapPlannedTripStop),
    orders: (r.orders ?? []).map(mapPlannedTripOrder),
    run: num(r.run),
    runs: num(r.runs),
    runChain: r.run_chain ?? '',
    window: r.window ?? '',
    createdAt: r.created_at ?? '',
    scheduledAt: r.scheduled_at ?? '',
    current: (r.run_state ?? 'current') !== 'later',
    afterRun: num(r.after_run),
    yourStopClosed: !!r.your_stop_closed,
    loadedBuckets: num(r.loaded_buckets),
  };
}

function mapSavedBucket(r: RawSavedTrolleyBucket): SavedTrolleyBucket {
  return {
    bucketId: r.bucket_id ?? '',
    variety: r.item_code ?? '',
    varietyLabel: r.item_name || r.item_code || '',
    shelfLocation: r.shelf_location ?? '',
    stemLength: r.stem_length ?? '',
    qty: typeof r.qty === 'number' ? r.qty : Number(r.qty ?? 0) || 0,
    uom: r.uom ?? '',
    oplName: r.opl_name ?? '',
    truck: r.truck ?? '',
  };
}

function mapTrolley(r: RawSavedTrolley): SavedTrolley {
  return {
    trolleyId: r.trolley_id ?? '',
    truckId: r.truck_id ?? '',
    buckets: (r.buckets ?? []).map(mapSavedBucket),
  };
}

/** A row setOfflineTrolleyFlags refused: `pli` names the pick row (newer servers),
 *  else only `bucket` (the bucket id, or the row name when it has none). */
export type FlagConflict = { pli: string | null; bucket: string; reason: string; truck: string | null; earlier: boolean };

/** A trolley id typed in: one word of letters, digits, '-' / '_' (PW-TROLLEY-01). */
const BARE_TROLLEY = /^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/;

export const karenBucketRequestsRepository = {
  /** Trolley QR shape: `{"<trolley_id>": "trolley"}`, or the trolley id typed in. */
  extractTrolleyIdFromScan(raw: string): string | null {
    const text = raw.trim();
    if (!text.startsWith('{') || !text.endsWith('}')) {
      return BARE_TROLLEY.test(text) ? text.toUpperCase() : null;
    }
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        const entry = Object.entries(parsed as Record<string, unknown>).find(
          ([, v]) => v === 'trolley',
        );
        return entry ? entry[0] : null;
      }
      return null;
    } catch {
      return null;
    }
  },

  /** Bucket QR shape: `{"<bucket_id>": "bucket"}`. */
  extractBucketIdFromScan(raw: string): string | null {
    const text = raw.trim();
    if (!text.startsWith('{') || !text.endsWith('}')) return null;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object') {
        const entry = Object.entries(parsed as Record<string, unknown>).find(
          ([, v]) => v === 'bucket',
        );
        return entry ? entry[0] : null;
      }
      return null;
    } catch {
      return null;
    }
  },

  async fetchAllocations(farm: string, fromDate?: string, toDate?: string): Promise<FetchAllocationsOutcome> {
    const raw = await karenBucketRequestsApi.fetchAllocatedBuckets(farm, fromDate, toDate);
    if ((raw.http_status_code && raw.http_status_code >= 400) || !Array.isArray(raw.data)) {
      // No list in the reply (a server error page, an expired session): not "nothing
      // waiting" -- the saved requests stay, nothing is pruned.
      return {
        kind: 'error',
        message: raw.error || raw.message || 'Failed to load pick list.',
      };
    }
    return {
      kind: 'ok',
      items: (raw.data ?? []).map(mapItem),
      vehicles: raw.vehicles ?? [],
    };
  },

  /** Upcoming planned trips coming to collect from `farm`. */
  async fetchPlannedTrips(farm: string, opls: string[] = []): Promise<FetchPlannedTripsOutcome> {
    const raw = await karenBucketRequestsApi.getFarmPlannedTrips(farm, opls);
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return {
        kind: 'ok',
        trips: (m.data ?? []).map(mapPlannedTrip),
        schedules: Object.entries(m.schedules ?? {}).map(([oplName, v]) => ({
          oplName,
          team: v?.team ?? '',
          sequence: num(v?.schedule),
          scheduled: !!v?.scheduled,
          qualityB: !!v?.quality_b,
        })),
        oplStates: Object.fromEntries(
          Object.entries(m.opl_states ?? {}).filter(([, v]) =>
            ['waiting', 'loaded', 'transit', 'arrived'].includes(v as string),
          ),
        ) as Record<string, OplServerState>,
        known: m.opl_states ? Object.keys(m.opl_states) : null,
        showUnscheduled: m.show_unscheduled == null ? true : !!m.show_unscheduled,
        groupByOrder: !!m.group_by_order,
        groupByTeam: !!m.group_by_team,
        groupFlat: m.group_by === 'none',
      };
    }
    return { kind: 'error', message: m.message ?? 'Failed to load planned trips.' };
  },

  async saveTrolley(args: {
    trolleyId: string;
    buckets: { oplName: string; bucketId: string }[];
  }): Promise<SaveTrolleyOutcome> {
    const raw = await karenBucketRequestsApi.saveTrolleyData({
      trolley_id: args.trolleyId,
      buckets: args.buckets.map((b) => ({
        opl_name: b.oplName,
        bucket_id: b.bucketId,
      })),
    });
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return { kind: 'ok', message: m.message ?? 'Saved.' };
    }
    return { kind: 'error', message: m.message ?? 'Save failed.' };
  },

  async loadSavedTrolleys(farm: string): Promise<LoadSavedOutcome> {
    const raw = await karenBucketRequestsApi.getSavedTrolleys(farm);
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return { kind: 'ok', trolleys: (m.data ?? []).map(mapTrolley) };
    }
    return {
      kind: 'error',
      message: m.message ?? 'Failed to load saved trolleys.',
    };
  },

  async loadTrolleyInTruck(args: {
    trolleyId: string;
    truckId: string;
  }): Promise<SaveTrolleyOutcome> {
    const raw = await karenBucketRequestsApi.loadTrolleyInTruck({
      trolley_id: args.trolleyId,
      truck_id: args.truckId,
    });
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return { kind: 'ok', message: m.message ?? 'Loaded.' };
    }
    return { kind: 'error', message: m.message ?? 'Load failed.' };
  },

  /** Move a planned trip to another truck (the planned pick-up truck didn't come). */
  async changeTripVehicle(args: { tripId: string; vehicle: string }): Promise<SaveTrolleyOutcome> {
    const raw = await karenBucketRequestsApi.changeTripVehicle({ name: args.tripId, vehicle: args.vehicle });
    const m = raw.message ?? {};
    if (m.status === 'success') return { kind: 'ok', message: m.message ?? `Trip moved to ${args.vehicle}.` };
    return { kind: 'error', message: m.message ?? 'Could not change the truck.' };
  },

  /** Trucks for the Load-to-truck picker (Vehicle, custom_dispatch_truck = 0). */
  async fetchDispatchTrucks(): Promise<
    { kind: 'ok'; trucks: { name: string; licensePlate: string }[] } | { kind: 'error'; message: string }
  > {
    const raw = await karenBucketRequestsApi.getDispatchTrucks();
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return {
        kind: 'ok',
        trucks: (m.trucks ?? [])
          .filter((t) => !!t.name)
          .map((t) => ({ name: t.name as string, licensePlate: t.license_plate || (t.name as string) })),
      };
    }
    return { kind: 'error', message: m.message ?? 'Failed to load trucks.' };
  },

  async setOfflineTrolleyFlags(args: {
    pliIds: string[];
    flag: 'loaded' | 'transit';
    truck?: string;
    keepShelf?: boolean;
    trip?: string;
  }): Promise<
    | {
        kind: 'ok';
        updated: number;
        conflicts: FlagConflict[];
        /** The pick rows the server flagged; null from an older server (refusals then
         *  name only the bucket). */
        accepted: string[] | null;
        /** Buckets of orders on no truck trip, left unflagged. */
        notScheduled: string[];
      }
    | { kind: 'error'; message: string }
  > {
    const raw = await karenBucketRequestsApi.setOfflineTrolleyFlags({
      pli_ids: args.pliIds,
      flag: args.flag,
      ...(args.truck ? { truck: args.truck } : {}),
      ...(args.keepShelf ? { keep_shelf: 1 as const } : {}),
      ...(args.trip ? { trip: args.trip } : {}),
    });
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return {
        kind: 'ok',
        updated: m.updated ?? 0,
        accepted: Array.isArray(m.accepted) ? m.accepted : null,
        notScheduled: Array.isArray(m.not_scheduled) ? m.not_scheduled : [],
        conflicts: (m.conflicts ?? []).map((c) => ({
          pli: c.pli || null,
          bucket: c.bucket ?? '',
          reason: c.reason ?? '',
          truck: c.truck ?? null,
          earlier: !!c.earlier,
        })),
      };
    }
    return { kind: 'error', message: m.message ?? 'Sync failed.' };
  },

  async deleteSavedTrolleys(args: {
    trolleyIds: string[];
    farm: string;
  }): Promise<DeleteTrolleysOutcome> {
    const raw = await karenBucketRequestsApi.deleteSavedTrolleys({
      trolley_ids: args.trolleyIds.join('|~|'),
      farm: args.farm,
    });
    const m = raw.message ?? {};
    if (m.status === 'success') {
      return {
        kind: 'ok',
        clearedCount: m.cleared_count ?? 0,
        skippedLoaded: m.skipped_loaded ?? [],
      };
    }
    return { kind: 'error', message: m.message ?? 'Delete failed.' };
  },

  async findBucketReplacement(
    pickListItem: string,
  ): Promise<
    | { kind: 'ok'; neededQty: number | null; candidates: ReplacementCandidate[] }
    | { kind: 'info'; message: string; moved: string }
    | { kind: 'error'; message: string }
  > {
    const raw = await karenBucketRequestsApi.findRequestedBucketReplacement(pickListItem, activeFarm());
    const m = raw.message ?? {};
    // Not missing: on a trolley / truck, shelved or issued -- where it is, not an error.
    if (m.status === 'info') return { kind: 'info', message: m.message ?? '', moved: m.moved ?? '' };
    if (m.status === 'success' && m.found && m.new_bucket) {
      const toCandidate = (c: RawReplacementCandidate): ReplacementCandidate => ({
        bucketId: c.new_bucket ?? '',
        shelf: c.shelf ?? '',
        variety: c.variety ?? '',
        stemLength: c.stem_length ?? '',
        availableQty: typeof c.available_qty === 'number' ? c.available_qty : null,
        harvestDate: c.harvest_date ?? '',
      });
      // Older servers send only the best match at the top level.
      const list = m.candidates?.length ? m.candidates : [m];
      return {
        kind: 'ok',
        neededQty: typeof m.needed_qty === 'number' ? m.needed_qty : null,
        candidates: list.map(toCandidate).filter((c) => c.bucketId),
      };
    }
    // The server answered and nothing matches: no candidates (the screen then offers
    // "not found"), not an error.
    if (m.found === false) return { kind: 'ok', neededQty: typeof m.needed_qty === 'number' ? m.needed_qty : null, candidates: [] };
    return { kind: 'error', message: m.message ?? 'No replacement bucket found.' };
  },

  async bucketIssueInfo(pickListItem: string): Promise<BucketIssueInfo | { kind: 'error'; message: string }> {
    const raw = await karenBucketRequestsApi.requestedBucketIssueInfo(pickListItem);
    const m = raw.message ?? {};
    if (m.status !== 'success') return { kind: 'error', message: m.message ?? 'Could not check where it was issued.' };
    return {
      kind: 'ok',
      line: m.line ?? '',
      thisIssued: !!m.this_issued,
      sameLine: !!m.same_line,
      issuedTo: (m.issued_to ?? []).map((r) => ({
        opl: r.opl,
        orderName: r.order_name ?? r.opl,
        team: r.team ?? '',
        sameLine: !!r.same_line,
      })),
    };
  },

  async markBucketIssued(pickListItem: string, report?: NotFoundReport): Promise<SaveTrolleyOutcome> {
    const raw = await karenBucketRequestsApi.markRequestedBucketIssued(pickListItem, report);
    const m = raw.message ?? {};
    if (m.status === 'success') return { kind: 'ok', message: m.message ?? 'Marked issued.' };
    return { kind: 'error', message: m.message ?? 'Could not mark it issued.' };
  },

  async markBucketNotFound(pickListItem: string, notes?: string, report?: NotFoundReport): Promise<SaveTrolleyOutcome> {
    const raw = await karenBucketRequestsApi.markRequestedBucketNotFound({
      pick_list_item: pickListItem,
      notes,
      scanned_shelf: report?.shelf,
      shelf_photo: report?.photo,
    });
    const m = raw.message ?? {};
    if (m.status === 'success') return { kind: 'ok', message: m.message ?? 'Marked not found.' };
    return { kind: 'error', message: m.message ?? 'Could not mark it not found.' };
  },

  /** Not-found report: the shelf scanned is the one the system put the bucket on. */
  async checkNotFoundShelf(
    pickListItem: string,
    scan: string,
  ): Promise<{ ok: boolean; expected: string; shelf: string; message: string }> {
    const raw = await karenBucketRequestsApi.checkNotFoundShelf(pickListItem, scan);
    const m = raw.message ?? {};
    return {
      ok: !!m.ok,
      expected: m.expected ?? '',
      shelf: m.shelf ?? '',
      message: m.message || (m.ok ? '' : 'Could not check the shelf.'),
    };
  },

  async fetchCompletedTrips(
    farm: string,
  ): Promise<{ kind: 'ok'; trips: CompletedTrip[] } | { kind: 'error'; message: string }> {
    const raw = await karenBucketRequestsApi.getFarmCompletedTrips(farm);
    const m = raw.message ?? {};
    if (m.status !== 'success') return { kind: 'error', message: m.message ?? 'Could not load completed trips.' };
    return {
      kind: 'ok',
      trips: (m.trips ?? []).map((t) => ({
        tripId: t.trip ?? '',
        vehicle: t.vehicle ?? '',
        salesFarm: t.sales_farm ?? '',
        tripDate: t.trip_date ?? '',
        status: t.status ?? '',
        run: t.run ?? 0,
        runs: t.runs ?? 0,
        runChain: t.run_chain ?? '',
        leftAt: t.left_at ?? '',
        planned: t.planned ?? 0,
        loaded: t.loaded ?? 0,
        leftBehind: t.left_behind ?? 0,
        carriedTo: t.carried_to ?? [],
        stopReopenable: !!t.stop_reopenable,
        arrived: !!t.arrived || !!t.arrived_at,
        orders: (t.orders ?? []).map((o) => ({
          opl: o.opl ?? '',
          deliveryDate: o.delivery_date ?? '',
          orderName: o.order_name ?? o.opl ?? '',
          customer: o.customer ?? '',
          varieties: o.varieties ?? '',
          buckets: o.buckets ?? 0,
          loaded: o.loaded ?? 0,
        })),
      })),
    };
  },

  async fetchShelvedBuckets(
    farm: string,
    deliveryDate?: string,
  ): Promise<
    | { kind: 'ok'; hub: string; sendsBuckets: boolean | null; salesFarms: string[]; trips: ShelvedTrip[] }
    | { kind: 'error'; message: string }
  > {
    const raw = await karenBucketRequestsApi.getFarmShelvedBuckets(farm, deliveryDate);
    const m = raw.message ?? {};
    if (m.status !== 'success') return { kind: 'error', message: m.message ?? 'Could not load shelved buckets.' };
    return {
      kind: 'ok',
      hub: m.hub || 'the packhouse',
      sendsBuckets: m.sends_buckets == null ? null : !!m.sends_buckets,
      salesFarms: m.sales_farms ?? [],
      trips: (m.trips ?? []).map((t) => ({
        tripId: t.trip ?? '',
        vehicle: t.vehicle ?? '',
        salesFarm: t.sales_farm ?? '',
        status: t.status ?? '',
        tripDate: t.trip_date ?? '',
        dispatchedAt: t.dispatched_at ?? '',
        arrivedAt: t.arrived_at ?? '',
        receivedAt: t.received_at ?? '',
        total: t.total ?? 0,
        shelved: t.shelved ?? 0,
        buckets: (t.buckets ?? []).map((b) => ({
          bucketId: b.bucket ?? '',
          opl: b.opl ?? '',
          variety: b.variety ?? '',
          stemLength: b.stem_length ?? '',
          stems: Number(b.stems) || 0,
          varietyColor: b.variety_color ?? '',
          orderName: b.order_name ?? b.opl ?? '',
          customer: b.customer ?? '',
          shelved: !!b.shelved,
          shelf: b.shelf ?? '',
          shelvedAt: b.shelved_at ?? '',
        })),
      })),
    };
  },

  /** Arrival at the transfer hub for a dispatched trip (see the API). */
  async tripArrival(args: {
    tripId: string;
    farm: string;
    action: 'status' | 'arrive' | 'complete';
  }): Promise<{ kind: 'ok'; arrival: TripArrival } | { kind: 'error'; message: string; unshelved: string[] }> {
    const raw = await karenBucketRequestsApi.tripArrival({ name: args.tripId, farm: args.farm, action: args.action });
    const m = raw.message ?? {};
    if (m.status !== 'success') {
      return { kind: 'error', message: m.message ?? 'Could not update the trip.', unshelved: m.unshelved ?? [] };
    }
    return {
      kind: 'ok',
      arrival: {
        tripId: m.name ?? args.tripId,
        hub: m.hub || 'the packhouse',
        tripStatus: m.trip_status ?? '',
        arrivedAt: m.arrived_at ?? '',
        receivedAt: m.received_at ?? '',
        total: m.total ?? 0,
        shelved: m.shelved ?? 0,
        waiting: m.waiting ?? [],
        farmTotal: m.farm_total ?? 0,
        farmShelved: m.farm_shelved ?? 0,
        buckets: (m.buckets ?? []).map((b) => ({
          bucket: b.bucket ?? '',
          opl: b.opl ?? '',
          shelved: !!b.shelved,
          offTruck: !!b.off_truck,
          deliveryDate: b.delivery_date ?? '',
        })),
      },
    };
  },

  async reopenTripStop(args: { tripId: string; farm: string }): Promise<SaveTrolleyOutcome> {
    const raw = await karenBucketRequestsApi.reopenTripStop({ name: args.tripId, farm: args.farm });
    const m = raw.message ?? {};
    if (m.status === 'success') {
      const n = m.left_behind ?? 0;
      return {
        kind: 'ok',
        message:
          m.mode === 'stop'
            ? `Stop reopened — load the ${n} bucket${n === 1 ? '' : 's'} left behind onto ${args.tripId}.`
            : `${n} bucket${n === 1 ? '' : 's'} left behind moved to ${(m.trips ?? []).join(', ')}.`,
      };
    }
    return { kind: 'error', message: m.message ?? 'Could not reopen the trip.' };
  },

  async closeTripStop(args: {
    tripId: string;
    farm: string;
    reason?: string;
    complete?: boolean;
    sendShort?: boolean;
  }): Promise<CloseTripStopOutcome> {
    const raw = await karenBucketRequestsApi.closeTripStop(closeTripStopPayload(args));
    return closeTripStopOutcome(raw.message);
  },

  async replaceBucket(
    pickListItem: string,
    newBucketId: string,
    reason?: ReplaceReason,
    notes?: string,
    correction?: ReplaceCorrection,
    report?: NotFoundReport,
  ): Promise<
    | { kind: 'ok'; newBucket: string; shelf: string; stemLength: string; message: string }
    | { kind: 'error'; message: string }
  > {
    const raw = await karenBucketRequestsApi.replaceRequestedBucket(
      pickListItem,
      newBucketId,
      reason,
      notes,
      correction,
      activeFarm(),
      report,
    );
    const m = raw.message ?? {};
    if (m.status === 'success' && m.new_bucket) {
      return {
        kind: 'ok',
        newBucket: m.new_bucket,
        shelf: m.shelf ?? '',
        stemLength: m.stem_length ?? '',
        message: m.message ?? 'Replaced.',
      };
    }
    return { kind: 'error', message: m.message ?? 'Replace failed.' };
  },
};
