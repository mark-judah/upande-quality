import { api } from '@/src/core/api/client';

export type SeaFreightLine = {
  soItem: string;
  variety: string;
  stemLength: string;
  orderedStems: number;
  plannedStems: number;
  harvestedStems: number;
  receivedStems: number;
};

export type SeaFreightBucket = {
  bucket: string;
  farm: string;
  greenhouse: string;
  stemLength: string;
  harvestDate: string;
  varieties: string[];
  stems: number;
  received: boolean;
  /** The sales farm the order's buckets go to. */
  hub: string;
  /** Received away from the hub: it is loaded and trucked there. */
  remote: boolean;
  loaded: boolean;
  arrived: boolean;
};

export type SeaFreightOrder = {
  name: string;
  orderName: string;
  customer: string;
  deliveryDate: string;
  plannedStems: number;
  harvestedStems: number;
  receivedStems: number;
  hub: string;
  lines: SeaFreightLine[];
  buckets: SeaFreightBucket[];
};

export const karenSeaFreightApi = {
  /** Open sea freight orders planned to the farm, with the buckets harvested for them there. */
  async buckets(farm: string | null): Promise<SeaFreightOrder[]> {
    const res = await api<{ message?: { orders?: SeaFreightOrder[] } }>({
      method: 'GET',
      url: '/api/method/upande_quality.api.sea_freight.buckets',
      params: farm ? { farm } : {},
    });
    return res?.message?.orders ?? [];
  },

  /** A received bucket scanned onto the truck to the order's sales farm. */
  async load(bucketId: string, farm: string | null): Promise<{ transfer: string; to_farm: string }> {
    const res = await api<{ message: { transfer: string; to_farm: string } }>({
      method: 'POST',
      url: '/api/method/upande_quality.api.sea_freight.load',
      data: { bucket_id: bucketId, farm },
    });
    return res.message;
  },

  /** A bucket off the truck, scanned in at the order's sales farm: its stems move there. */
  async arrive(bucketId: string, farm: string | null): Promise<{ moved: boolean }> {
    const res = await api<{ message: { moved: boolean } }>({
      method: 'POST',
      url: '/api/method/upande_quality.api.sea_freight.arrive',
      data: { bucket_id: bucketId, farm },
    });
    return res.message;
  },
};
