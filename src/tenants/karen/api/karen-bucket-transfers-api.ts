import { api } from '@/src/core/api/client';

/** One transferred bucket (in-transit or shelved) inside an order group. */
export type RawInTransitBucket = {
  bucket_id?: string;
  variety?: string;
  stems?: number;
  stem_length?: string;
  shelf?: string;
  /** 1 = shelved at the packhouse, 0 = still incoming/in transit. */
  shelved?: number;
  /** 1 = issued out of the coldroom to the order. */
  issued?: number;
  /** 1 = at the packhouse (its trolley scanned in, or shelved). */
  arrived?: number;
};

/** One order group of transferred buckets. */
export type RawInTransitGroup = {
  opl_name?: string;
  order_name?: string;
  customer?: string;
  farm?: string;
  truck?: string;
  delivery_date?: string;
  total?: number;
  shelved_count?: number;
  issued_count?: number;
  arrived_count?: number;
  buckets?: RawInTransitBucket[];
  /** Packhouse Schedule: its team's place (0 = not scheduled), the team, and
   *  whether it is the first order with a bucket still to shelve. */
  schedule?: number;
  team?: string;
  shelve_next?: boolean;
  /** 1 = a Quality B pick list: received in one go (no shelving) and issued then. */
  quality_b?: number;
};

export type RawInTransitResponse = {
  message?: {
    status?: string;
    from_date?: string;
    to_date?: string;
    groups?: RawInTransitGroup[];
    message?: string;
  };
};

export type RawQualityBReceive = {
  message?: { received?: number; issued?: number; failed?: { bucket?: string; message?: string }[] };
  exception?: string;
  _server_messages?: string;
};

export type RawTrolleyBucket = {
  bucket: string;
  orders?: string[];
  variety?: string;
  stem_length?: string;
  stems?: number;
  truck?: string;
  arrived?: boolean;
  team?: string;
  sequence?: number;
  farm?: string;
  shelved?: boolean;
};

export type RawTrolleyTeam = { team?: string; buckets?: RawTrolleyBucket[]; total?: number; arrived?: number };

export type RawTrolleyArrival = {
  message?: {
    trolley?: string;
    farms?: string[];
    bucket?: string;
    already?: boolean;
    scan?: boolean;
    confirm?: boolean;
    counted?: number;
    expected?: number;
    submitted?: string[];
    teams?: RawTrolleyTeam[];
    total?: number;
    arrived?: number;
    message?: string;
  };
  exception?: string;
  _server_messages?: string;
};

export type RawReceivedTrolleys = {
  message?: {
    date?: string;
    trolleys?: { trolley: string; farms?: string[]; total?: number; arrived?: number; last_scan?: string }[];
  };
};

const TROLLEY_ARRIVAL = '/api/method/upande_packhouse.api.remote_transfer.trolley_arrival';

export const karenBucketTransfersApi = {
  /** Step 1 at the hub: a trolley off the truck -- its buckets per team, in packing sequence. */
  trolleyBuckets(trolleyId: string): Promise<RawTrolleyArrival> {
    return api<RawTrolleyArrival>({
      method: 'POST',
      url: `${TROLLEY_ARRIVAL}.trolley_buckets`,
      data: { trolley_id: trolleyId },
      validateStatus: () => true,
    });
  },

  /** The trolleys with a bucket scanned in today at this station, newest first. */
  receivedTrolleys(farm?: string): Promise<RawReceivedTrolleys> {
    return api<RawReceivedTrolleys>({
      method: 'POST',
      url: `${TROLLEY_ARRIVAL}.received_trolleys`,
      data: farm ? { farm } : {},
      validateStatus: () => true,
    });
  },

  /** Step 2a: how many buckets QC received physically, against those loaded. All of them:
   *  one bucket is scanned to confirm (`bucket`), then every one arrives; fewer: each received
   *  bucket is scanned (step 2b). */
  countTrolley(trolleyId: string, count: number, farm?: string, bucket?: string): Promise<RawTrolleyArrival> {
    return api<RawTrolleyArrival>({
      method: 'POST',
      url: `${TROLLEY_ARRIVAL}.count_trolley`,
      data: { trolley_id: trolleyId, count, ...(farm ? { farm } : {}), ...(bucket ? { bucket } : {}) },
      validateStatus: () => true,
    });
  },

  /** Step 2b: a bucket off that trolley scanned in -- it has arrived now. */
  markBucketArrived(trolleyId: string, bucket: string, farm?: string): Promise<RawTrolleyArrival> {
    return api<RawTrolleyArrival>({
      method: 'POST',
      url: `${TROLLEY_ARRIVAL}.mark_bucket_arrived`,
      data: { trolley_id: trolleyId, bucket, ...(farm ? { farm } : {}) },
      validateStatus: () => true,
    });
  },

  /** Every bucket of a Quality B pick list on the truck received at the sales farm and issued to its order. */
  receiveQualityB(oplName: string): Promise<RawQualityBReceive> {
    return api<RawQualityBReceive>({
      method: 'POST',
      url: '/api/method/upande_packhouse.api.quality_b_receive.receive',
      data: { opl_name: oplName },
      validateStatus: () => true,
    });
  },

  /** Transferred buckets (in-transit + shelved) for the delivery-date window,
   *  grouped by order (all farms). */
  getInTransitBuckets(fromDate: string, toDate: string): Promise<RawInTransitResponse> {
    return api<RawInTransitResponse>({
      method: 'POST',
      url: '/api/method/upande_quality.mobile.api.getInTransitBuckets',
      data: { from_date: fromDate, to_date: toDate },
      validateStatus: () => true,
    });
  },
};
