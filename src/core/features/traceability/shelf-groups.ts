/** One bucket on a shelf: its Shelf Item rows (one per variety, sometimes split) under one id. */
export type ShelfBucketGroup<T> = {
  bucketId: string;
  /** Every Shelf Item row of the bucket, in shelf order. */
  rows: T[];
  /** Its varieties: rows of the same variety and stem length summed into one line. */
  contents: { variety: string; stemLength: string; stems: number }[];
  stems: number;
};

/** Shelf Item rows grouped by bucket id (case ignored), in the order the buckets first appear. */
export function groupShelfRows<
  T extends { bucketId: string; variety: string; stemLength: string },
>(rows: T[], stemsOf: (row: T) => number): ShelfBucketGroup<T>[] {
  const groups = new Map<string, ShelfBucketGroup<T>>();
  for (const row of rows) {
    const key = (row.bucketId || '').trim().toUpperCase();
    let g = groups.get(key);
    if (!g) {
      g = { bucketId: key, rows: [], contents: [], stems: 0 };
      groups.set(key, g);
    }
    g.rows.push(row);
    const stems = stemsOf(row) || 0;
    g.stems += stems;
    const line = g.contents.find(
      (c) => c.variety === row.variety && c.stemLength === row.stemLength,
    );
    if (line) line.stems += stems;
    else
      g.contents.push({
        variety: row.variety,
        stemLength: row.stemLength,
        stems,
      });
  }
  return [...groups.values()];
}

/** 'Dinara · 72cm · 54 stems' */
export function contentLine(c: {
  variety: string;
  stemLength: string;
  stems: number;
}): string {
  return [c.variety, c.stemLength, `${c.stems} stems`]
    .filter(Boolean)
    .join(' · ');
}
