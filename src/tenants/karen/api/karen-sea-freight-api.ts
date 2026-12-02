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
};

export type SeaFreightOrder = {
  name: string;
  orderName: string;
  customer: string;
  deliveryDate: string;
  plannedStems: number;
  harvestedStems: number;
  receivedStems: number;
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
};
