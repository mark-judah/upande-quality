export type TraceabilityStatus =
  | 'Harvested'
  | 'Graded'
  | 'Received'
  | 'On Shelf'
  | 'Pending Issue'
  | 'Issued';

export type RoseType = 'Standards' | 'Spray Roses';

export type StageName =
  | 'Harvest'
  | 'Grading'
  | 'Receiving'
  | 'Quarantine Rejects'
  | 'Shelving'
  | 'Allocation'
  | 'Issued'
  // Remote transfer (farm → packhouse by truck), from getTraceability's remote_transfers.
  | 'Awaiting transfer'
  | 'Not found at farm'
  | 'Left remote shelf'
  | 'On trolley'
  | 'Loaded on truck'
  | 'In transit'
  | 'Off the truck'
  | 'Shelved at sales farm'
  | 'Stock moved'
  // Logged steps (Bucket Transfer Event): refusals, wrong-farm shelving, truck left / arrived.
  | 'Load refused'
  | 'Left the farm'
  | 'Arrived at packhouse'
  | 'Shelving farm corrected'
  | 'Shelving refused'
  | 'Shelved at remote farm'
  | 'Removed from wrong shelf'
  | 'Ready for packing';

export type WhoKind = 'payroll' | 'user' | '';

export type JourneyStage = {
  stage: StageName;
  doc: string;
  date: string;
  datetime: string;
  variety: string;
  stemLength: string;
  qty: number | null;
  who: string;          // payroll number, when available
  whoKind: WhoKind;
  user: string;         // frappe user account
  detail: string;
  /** Harvest-stage extras (from the Harvesting Stock Entry). Optional so other
   *  tenants' repositories need not populate them. */
  harvestTime?: string;   // posting_time of the harvest, HH:MM:SS
  cutStage?: string;      // custom_cut_stage
  receivingTime?: string; // posting_time of the receiving, HH:MM:SS
  shelvingTime?: string;  // time portion of the Shelf Item date_added, HH:MM:SS
};

export type BunchInfo = {
  bunchId: string;
  variety: string;
  stemLength: string;
  bunchSize: string;
  farm: string;
};

/** One bunch in a spray-roses grading session. */
export type SessionBunch = {
  bunchId: string;
  variety: string;
  stemLength: string;
  bunchSize: string;
  gradingSe: string;
  gradingStemLength: string;
  gradedBy: string;
  issuedOpl: string;
};

/** Allocation snapshot from Bucket Allocation Status — canonical for "how many stems
 *  are allocated vs available right now". */
export type BucketAllocationSnapshot = {
  exists: boolean;
  variety: string;
  stemLength: string;
  shelfLocation: string;
  shelfFarm: string;
  totalQuantity: number;
  allocatedQuantity: number;
  availableQuantity: number;
  isAllocated: boolean;
  fullyAllocated: boolean;
  harvestDate: string;
};

// ── Box traceability ────────────────────────────────────────────────────────
// A box holds several buckets, each with its own greenhouse→pick trail; they
// converge at packing and dispatch. Separate from the single-trail bucket/bunch
// journey model above.
export type BoxHarvest = {
  greenhouse: string;
  farm: string;
  harvester: string;
  cutStage: string;
  date: string;
  time: string;
};
export type BoxReceiving = { warehouse: string; date: string; time: string };
export type BoxGrading = { gradedBy: string; stemLength: string; bunchId: string; date: string };
export type BoxShelving = { shelf: string; greenhouse: string; date: string; shelvedBy: string };
export type BoxPicked = { forBox: string; date: string; pickedBy: string };

export type BoxBucketTrace = {
  bucket: string;
  variety: string;
  stemLength: string;
  harvest: BoxHarvest | null;
  receiving: BoxReceiving | null;
  grading: BoxGrading | null;
  shelving: BoxShelving | null;
  picked: BoxPicked | null;
};

export type BoxDispatch = {
  salesOrder: string;
  orderName: string;
  customer: string;
  consignee: string;
  deliveryPoint: string;
  freightAgent: string;
  truck: string;
  deliveryNote: string;
  delivered: boolean;
  date: string;
};

export type BoxTraceability = {
  boxLabel: string;
  boxNumber: string;
  boxTotalCount: string;
  orderPickList: string;
  orderName: string;
  customer: string;
  length: string;
  packRate: string;
  farm: string;
  packedOn: string;
  packedBy: string;
  exactBuckets: boolean;
  buckets: BoxBucketTrace[];
  dispatch: BoxDispatch;
};

/** One step of a bucket journey (Bucket Journey page's events). */
export type JourneyStep = {
  t: string;
  title: string;
  where: string;
  who: string;
  line: string;
  tone: string;
};

/** One use of a bucket: harvest -> wherever it is (or ended). */
export type BucketJourney = {
  number: number;
  state: string;
  stateDetail: string;
  tone: string;
  variety: string;
  stemLength: string;
  farm: string;
  stems: number;
  startDate: string;
  endDate: string;
  steps: JourneyStep[];
};

export type BucketJourneys = {
  total: number;
  current: BucketJourney | null;
  /** Newest first, at most 5. */
  earlier: BucketJourney[];
};

/** A bucket on a shelf right now (a mixed bucket: one per variety). */
export type ShelfBucket = {
  /** Its Shelf Item row: what Clear from shelf removes. */
  shelfItem: string;
  bucketId: string;
  variety: string;
  stemLength: string;
  stems: number;
  greenhouse: string;
  shelvedOn: string;
  harvestDate: string;
  ageDays: number | null;
  user: string;
  /** Orders holding its stems (not issued). */
  orders: { order: string; salesOrder: string; stems: number }[];
};

/** A bucket shelved onto the shelf, or taken off it (Shelving Log). */
export type ShelfMove = {
  bucketId: string;
  variety: string;
  stemLength: string;
  stems: number;
  reason: string;
  shelvedOn: string;
  removedOn: string;
  user: string;
};

export type ShelfTraceability = {
  shelf: string;
  farm: string;
  capacity: number;
  buckets: number;
  onShelf: ShelfBucket[];
  /** Newest first. */
  history: ShelfMove[];
};

export type TraceabilitySnapshot = {
  kind: 'bucket' | 'bunch' | 'box' | 'shelf';
  roseType: RoseType;
  bucketId: string;
  bunchId: string;
  status: TraceabilityStatus;
  variety: string;
  farm: string;
  greenhouse: string;
  stemLength: string;
  numberOfStems: number | null;
  /** What the bucket holds, per variety and stem length (a mixed bucket has several). */
  contents?: { variety: string; stemLength: string; stems: number }[];
  date: string | null;
  batchNo: string;
  sessionSize: number;
  bunchInfo: BunchInfo | null;
  bunches: SessionBunch[];
  stages: JourneyStage[];
  warnings: string[];
  allocation: BucketAllocationSnapshot | null;
  /** Populated only when kind === 'box'. */
  box?: BoxTraceability | null;
  /** Populated only when kind === 'shelf'. */
  shelf?: ShelfTraceability | null;
  /** The bucket's journeys: the current one and up to 5 before it. */
  journeys?: BucketJourneys | null;
  /** The shelf the bucket is on right now ('' or absent: on no shelf), and its farm. */
  currentShelf?: string;
  currentShelfFarm?: string;
  /** On no shelf: the last shelf it was actually on. */
  lastShelf?: string;
};

export type TraceabilityQuery =
  | { kind: 'bucket'; id: string }
  | { kind: 'bunch'; id: string }
  | { kind: 'box'; id: string }
  | { kind: 'shelf'; id: string };

/** Traceability is read-only by design — actions live in the Replacement feature. */
export interface TraceabilityRepository {
  lookup(query: TraceabilityQuery): Promise<TraceabilitySnapshot>;
  /** Take one bucket row off its shelf (Shelf Clearer role), logged as Shelf Cleared. Optional per tenant. */
  clearShelfItem?(shelfItem: string): Promise<{ ok: boolean; message: string }>;
}
