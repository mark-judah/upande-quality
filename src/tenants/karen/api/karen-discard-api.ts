import { api } from '@/src/core/api/client';

export type DiscardReason =
  | 'bucket_id_missing'
  | 'not_received'
  | 'already_discarded'
  | 'bucket_allocated'
  | 'bucket_too_young'
  | 'unknown_error';

export type RawDiscardPayload = {
  bucket_id?: string;
  age_days?: number;
  variety?: string;
  stems?: number;
  discard_entry?: string;
  override_age?: boolean;
  removed_from_shelves?: string[];
};

export type RawDiscardResponse = {
  status?: 'success' | 'failed' | 'error' | string;
  reason?: DiscardReason | string;
  message?: string;
  payload?: RawDiscardPayload;
};

/** One bucket on the farm's discard work-list (from an Approved Discard Request). */
export type RawDiscardListBucket = {
  bucket_id?: string;
  shelf?: string;
  variety?: string;
  stem_qty?: number;
  age_days?: number;
  is_shelved?: number;
  greenhouse?: string;
  stem_length?: string;
  discard_request?: string;
  discarded?: number;
  discarded_at?: string;
  discarded_by?: string;
  discarded_by_name?: string;
  /** Why the bucket can't be discarded (allocated, no longer on a shelf); absent when it can. */
  blocked_reason?: string | null;
};

/** A Discard Request with its buckets, both to discard and already discarded. */
export type RawDiscardRequestGroup = {
  name?: string;
  requested_date?: string;
  requested_by?: string;
  requested_by_name?: string;
  approved_by?: string;
  approved_by_name?: string;
  buckets?: RawDiscardListBucket[];
};

export type RawDiscardListResponse = {
  message?: {
    status?: string;
    farm?: string;
    /** Buckets still to discard (flat). */
    buckets?: RawDiscardListBucket[];
    /** Same list grouped by request, plus discarded buckets. Absent on older servers. */
    requests?: RawDiscardRequestGroup[];
    message?: string;
  };
};

export const karenDiscardApi = {
  /** The farm's discard work-list — buckets on Approved Discard Requests. */
  getDiscardRequestBuckets(farm: string): Promise<RawDiscardListResponse> {
    return api<RawDiscardListResponse>({
      method: 'POST',
      url: '/api/method/upande_quality.mobile.api.getDiscardRequestBuckets',
      data: { farm },
    });
  },

  async createDiscardEntry(
    bucketId: string,
    opts?: { fromDiscardRequest?: boolean; farm?: string },
  ): Promise<RawDiscardResponse> {
    const res = await api<{ data?: RawDiscardResponse } | RawDiscardResponse>({
      method: 'POST',
      url: '/api/method/upande_quality.mobile.api.createDiscardEntry',
      data: {
        bucket_id: bucketId,
        // Signals the server to verify the bucket is on an Approved Discard
        // Request for the farm, then bypass the age + allocation validations.
        ...(opts?.fromDiscardRequest ? { from_discard_request: 1 } : {}),
        ...(opts?.farm ? { farm: opts.farm } : {}),
      },
    });
    const unwrapped = res as { data?: RawDiscardResponse } & RawDiscardResponse;
    return unwrapped.data ?? unwrapped;
  },
};
