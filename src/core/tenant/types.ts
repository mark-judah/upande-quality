export type DrawerItem = {
  label: string;
  /** matches a route file under app/ */
  route:
    | 'traceability'
    | 'replacement'
    | 'edit-details'
    | 'pending-reshelving'
    | 'receiving'
    | 'shelving'
    | 'shelf-operations'
    | 'free-shelves'
    | 'issue-offline'
    | 'bucket-count'
    | 'discards'
    | 'bucket-requests'
    | 'bucket-transfers'
    | 'bucket-return-dispatch'
    | 'bucket-return-receipt'
    | 'solution-mixing'
    | 'temperature-log'
    | 'product-temperature'
    | 'freight-dispatch'
    | 'sea-freight'
    | 'cleaning-record'
    | 'inspection-log'
    | 'intake-qc'
    | 'coldroom-qc'
    | 'packhouse-qc'
    | 'packhouse-checks'
    | 'packhouse-inspection'
    | 'packhouse-cleaning'
    | 'packhouse-glass'
    | 'vehicle-inspection'
    | 'greenhouse-integrity'
    | 'greenhouse-pest'
    | 'bucket-cleaning'
    | 'vaselife'
    | 'flower-audit'
    | 'flower-audit-entry';
  icon: string; // Ionicons name
  /** When set, the item is hidden unless the signed-in user holds this role. */
  role?: string;
  /** When true, the screen renders a "Coming soon" placeholder regardless of
   *  tenant — used for surfaced-but-not-yet-built control points. */
  comingSoon?: boolean;
};
