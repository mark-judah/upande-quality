import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { format, parseISO } from 'date-fns';
import { Screen } from '@/src/core/ui/Screen';
import { Card, Alert } from '@/src/core/ui/Card';
import { SkeletonCards } from '@/src/core/ui/SkeletonCards';
import { Button } from '@/src/core/ui/Button';
import { BottomSheet, Dialog } from '@/src/core/ui/Dialog';
import { useToast } from '@/src/core/ui/Toast';
import { ScannedStamp } from '@/src/core/ui/ScannedStamp';
import { ScanField, type ScanFieldHandle } from '@/src/core/scanning/ScanField';
import { focusWhenReady } from '@/src/core/scanning/focus';
import { useTraceabilityStore } from './store';
import { Ionicons } from '@expo/vector-icons';
import type {
  BoxBucketTrace,
  BoxTraceability,
  BucketJourney,
  BucketJourneys,
  JourneyStage,
  SessionBunch,
  ShelfBucket,
  ShelfTraceability,
  TraceabilityQuery,
  TraceabilityRepository,
  TraceabilitySnapshot,
  TraceabilityStatus,
} from './types';
import { contentLine, groupShelfRows, type ShelfBucketGroup } from './shelf-groups';
import { COLORS, fontFamily, scaleFont } from '@/src/core/theme';

type Props = { repository: TraceabilityRepository };

function parseScan(raw: string): TraceabilityQuery {
  const trimmed = raw.trim();
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;

      if (typeof obj.shelf === 'string' && obj.shelf.trim()) {
        return { kind: 'shelf', id: obj.shelf.trim() };
      }
      if (typeof obj.box_label === 'string' && obj.box_label.trim()) {
        return { kind: 'box', id: obj.box_label.trim() };
      }
      if (typeof obj.bunch_id === 'string' && obj.bunch_id.trim()) {
        return { kind: 'bunch', id: obj.bunch_id.trim() };
      }
      if (typeof obj.bucket_id === 'string' && obj.bucket_id.trim()) {
        return { kind: 'bucket', id: obj.bucket_id.trim() };
      }

      for (const [id, kind] of Object.entries(obj)) {
        if (kind === 'box') return { kind: 'box', id };
        if (kind === 'bucket') return { kind: 'bucket', id };
        if (kind === 'bunch') return { kind: 'bunch', id };
      }
    }
  } catch {
    // not JSON
  }
  // A box label carries its own prefix (BOX-OPL-…); everything else is a bucket.
  if (/^box[-_]/i.test(trimmed)) {
    return { kind: 'box', id: trimmed };
  }
  // A shelf id is a farm prefix and a place (KPK-O12M); bucket ids have no dash.
  if (/^[a-z]{2,4}-[a-z0-9]+$/i.test(trimmed)) {
    return { kind: 'shelf', id: trimmed.toUpperCase() };
  }
  return { kind: 'bucket', id: trimmed };
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return format(parseISO(iso), 'd MMM yyyy');
  } catch {
    return iso;
  }
}

/** "2026-09-22 11:06:05" → "22 Sep 2026 11:06"; date-only → "22 Sep 2026". */
function formatDateTime(v: string | null | undefined): string {
  if (!v) return '—';
  const parts = String(v).trim().split(' ');
  const d = formatDate(parts[0]);
  if (parts[1]) return `${d} ${parts[1].slice(0, 5)}`;
  return d;
}

const STATUS_STYLE: Record<TraceabilityStatus, { bg: string; fg: string }> = {
  Harvested:       { bg: '#e6f9ee', fg: '#1a8a3a' },
  Graded:          { bg: '#f0ecfe', fg: '#7c5cfc' },
  Received:        { bg: '#f0ecfe', fg: '#7c5cfc' },
  'On Shelf':      { bg: '#e8f0fe', fg: '#2490ef' },
  'Pending Issue': { bg: '#fff3e0', fg: '#9a5a00' },
  Issued:          { bg: '#e6f9ee', fg: '#1a8a3a' },
};

export function TraceabilityScreen({ repository }: Props) {
  const scanRef = useRef<ScanFieldHandle>(null);
  const { loading, error, snapshot, scannedKind, scannedId, fetch, reset } = useTraceabilityStore();

  useEffect(() => () => reset(), [reset]);

  const onScan = (raw: string) => fetch(repository, parseScan(raw));

  // No "Next scan": once a result (or error) is back the field clears and takes
  // focus again, so the next bucket / bunch / box is simply scanned and replaces
  // it. The field never shows the soft keyboard, so refocusing doesn't cover the
  // result.
  useEffect(() => {
    if (loading) return;
    scanRef.current?.clear();
    focusWhenReady(scanRef);
  }, [loading, snapshot, error]);

  return (
    <Screen title="Traceability">
      <Card title="Scan a bucket, bunch, box or shelf">
        <Text style={s.helper}>
          Scan a bucket, bunch, box or shelf QR to view its journey. To make changes, use the Replacement page.
        </Text>
        <View style={{ height: 12 }} />
        <ScanField
          ref={scanRef}
          onScan={onScan}
          autoFocus
          editable={!loading}
          placeholder="Bucket / Bunch / Box / Shelf ID"
        />
      </Card>

      {/* Stamped the moment it is scanned, while its journey loads. */}
      {loading && scannedId ? <ScannedStamp kind={scannedKind ?? 'bucket'} id={scannedId} loading /> : null}
      {loading ? (
        <SkeletonCards cards={2} rows={4} />
      ) : error ? (
        <Alert tone="danger">{error}</Alert>
      ) : snapshot && snapshot.kind === 'box' && snapshot.box ? (
        <BoxSnapshot box={snapshot.box} />
      ) : snapshot && snapshot.kind === 'shelf' && snapshot.shelf ? (
        <ShelfSnapshot
          shelf={snapshot.shelf}
          onBucket={(id) => fetch(repository, { kind: 'bucket', id })}
          onClear={repository.clearShelfItem ? (item) => repository.clearShelfItem!(item) : undefined}
          onCleared={(shelfId) => fetch(repository, { kind: 'shelf', id: shelfId })}
        />
      ) : snapshot ? (
        <Snapshot data={snapshot} scannedBunchId={scannedKind === 'bunch' ? scannedId : null} />
      ) : (
        <Card><Text style={s.muted}>No bucket, bunch, box or shelf scanned yet.</Text></Card>
      )}

    </Screen>
  );
}

// ── Shelf traceability view ───────────────────────────────────────────────────

/** A shelf: what is on it now (tap a bucket for its own traceability), then its latest moves, newest first. */
function ShelfSnapshot({
  shelf,
  onBucket,
  onClear,
  onCleared,
}: {
  shelf: ShelfTraceability;
  onBucket: (bucketId: string) => void;
  onClear?: (shelfItem: string) => Promise<{ ok: boolean; message: string }>;
  onCleared: (shelfId: string) => void;
}) {
  const full = shelf.buckets >= shelf.capacity;
  // One bucket per card: its Shelf Item rows (one per variety) under its id.
  const buckets = useMemo(() => groupShelfRows(shelf.onShelf, (b) => b.stems), [shelf.onShelf]);
  const [info, setInfo] = useState<ShelfBucketGroup<ShelfBucket> | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);
  const { showSuccess, showError } = useToast();
  // Clear takes the whole bucket off: every one of its rows.
  const clear = async () => {
    if (!info || !onClear) return;
    setClearing(true);
    try {
      let out: { ok: boolean; message: string } = { ok: true, message: '' };
      for (const row of info.rows) {
        if (!row.shelfItem) continue;
        out = await onClear(row.shelfItem);
        if (!out.ok) break;
      }
      if (out.ok) {
        showSuccess(`${info.bucketId.toUpperCase()} cleared from ${shelf.shelf}.`);
        setConfirm(false);
        setInfo(null);
        onCleared(shelf.shelf);
      } else {
        showError(out.message || 'Could not clear the bucket.');
      }
    } catch (e) {
      showError((e as Error)?.message || 'Could not clear the bucket.');
    } finally {
      setClearing(false);
    }
  };
  return (
    <>
      <Card>
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.bucketLabel}>SHELF</Text>
            <Text style={s.bucketId}>{shelf.shelf.toUpperCase()}</Text>
            {shelf.farm ? <Text style={s.subId}>{shelf.farm}</Text> : null}
          </View>
          <View style={[s.badge, { backgroundColor: full ? '#fff3e0' : '#e6f9ee' }]}>
            <Text style={[s.badgeText, { color: full ? '#9a5a00' : '#1a8a3a' }]}>
              {shelf.buckets}/{shelf.capacity} buckets
            </Text>
          </View>
        </View>
      </Card>

      <Card title="On the shelf now">
        {buckets.length === 0 ? (
          <Text style={s.muted}>Empty.</Text>
        ) : (
          buckets.map((g) => {
            const b = g.rows[0];
            const orders = g.rows.flatMap((r) => r.orders);
            return (
            <Pressable
              key={g.bucketId}
              onPress={() => onBucket(g.rows[0].bucketId)}
              style={[s.bunchRow, s.shelfBucket]}
              accessibilityRole="button"
            >
              <View style={{ flex: 1 }}>
                <Text style={s.bunchId}>
                  {[g.bucketId, b.ageDays != null ? `${b.ageDays}d old` : ''].filter(Boolean).join('  ·  ')}
                </Text>
                {g.contents.map((c) => (
                  <Text key={`${c.variety}-${c.stemLength}`} style={s.bucketHeadSub}>
                    {contentLine(c)}
                  </Text>
                ))}
                <Text style={s.stageDetail}>
                  {`Shelved ${formatDateTime(b.shelvedOn)}${b.user ? ` by ${b.user}` : ''}`}
                </Text>
                {orders.length ? (
                  <Text style={s.stageDetail}>
                    {orders.map((o) => `${o.order} (${o.stems})`).join(', ')}
                  </Text>
                ) : (
                  <Text style={s.stageWho}>Not allocated</Text>
                )}
              </View>
              <Pressable
                onPress={() => setInfo(g)}
                hitSlop={8}
                style={s.infoBtn}
                accessibilityRole="button"
                accessibilityLabel={`Info for ${g.bucketId}`}
              >
                <Ionicons name="information-circle-outline" size={16} color={COLORS.text} />
                <Text style={s.infoBtnText}>Info</Text>
              </Pressable>
            </Pressable>
            );
          })
        )}
      </Card>

      <BottomSheet
        visible={!!info && !confirm}
        onClose={() => setInfo(null)}
        title={info ? info.bucketId.toUpperCase() : ''}
        subtitle={`On ${shelf.shelf}${shelf.farm ? ` · ${shelf.farm}` : ''}`}
      >
        {info ? (
          <>
            {info.contents.map((c) => (
              <Row key={`${c.variety}-${c.stemLength}`} label={[c.variety, c.stemLength].filter(Boolean).join(' · ') || '—'} value={`${c.stems} stems`} />
            ))}
            {info.contents.length > 1 ? <Row label="Stems" value={String(info.stems)} /> : null}
            <Row label="Age" value={info.rows[0].ageDays != null ? `${info.rows[0].ageDays} days` : '—'} />
            <Row label="Shelved" value={formatDateTime(info.rows[0].shelvedOn)} />
            {info.rows[0].user ? <Row label="Shelved by" value={info.rows[0].user} /> : null}
            <Row
              label="Orders"
              value={
                info.rows.some((r) => r.orders.length)
                  ? info.rows.flatMap((r) => r.orders).map((o) => `${o.order} (${o.stems})`).join(', ')
                  : 'Not allocated'
              }
            />
            <View style={{ height: 16 }} />
            {onClear && info.rows.some((r) => r.shelfItem) ? (
              <Button label="Clear from shelf" onPress={() => setConfirm(true)} style={s.clearBtn} />
            ) : null}
            <View style={{ height: 8 }} />
            <Button label="Open its traceability" variant="outline" onPress={() => { const id = info.rows[0].bucketId; setInfo(null); onBucket(id); }} />
          </>
        ) : null}
      </BottomSheet>

      <Dialog
        visible={confirm && !!info}
        onClose={() => setConfirm(false)}
        busy={clearing}
        icon={{ name: 'trash-outline', tone: 'danger' }}
        title={`Clear ${info ? info.bucketId.toUpperCase() : ''} from ${shelf.shelf}?`}
        subtitle="Only when the bucket is not physically on this shelf."
        actions={
          <>
            <Button label="No" variant="outline" onPress={() => setConfirm(false)} disabled={clearing} style={{ flex: 1 }} />
            <Button label={clearing ? 'Clearing…' : 'Yes, clear'} onPress={clear} loading={clearing} style={{ ...s.clearBtn, flex: 1 }} />
          </>
        }
      />

      {shelf.history.length > 0 && (
        <Card title="Latest moves">
          {shelf.history.map((h, i) => {
            const off = !!h.removedOn && h.removedOn !== 'None';
            return (
              <TraceStage
                key={`${h.bucketId}-${h.shelvedOn}-${i}`}
                name={`${h.bucketId.toUpperCase()} · ${off ? h.reason || 'Taken off' : 'Shelved'}`}
                date={off ? h.removedOn : h.shelvedOn}
                lines={[h.variety, h.stemLength, h.stems ? `${h.stems} stems` : '', h.user ? `by ${h.user}` : '']}
                isLast={i === shelf.history.length - 1}
              />
            );
          })}
        </Card>
      )}
    </>
  );
}

// ── Box traceability view ─────────────────────────────────────────────────────

function BoxSnapshot({ box }: { box: BoxTraceability }) {
  const dp = box.dispatch;
  return (
    <>
      <Card>
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.bucketLabel}>BOX</Text>
            <Text style={s.bucketId}>{box.boxLabel.toUpperCase() || '—'}</Text>
            <Text style={s.subId}>
              {box.orderName || box.orderPickList || '—'}
              {box.customer ? `  ·  ${box.customer}` : ''}
            </Text>
          </View>
          <View style={[s.badge, { backgroundColor: box.exactBuckets ? '#e6f9ee' : '#fff3e0' }]}>
            <Text style={[s.badgeText, { color: box.exactBuckets ? '#1a8a3a' : '#9a5a00' }]}>
              {box.buckets.length} bucket{box.buckets.length === 1 ? '' : 's'}
            </Text>
          </View>
        </View>
      </Card>

      <Card title="Box details">
        <Row label="Order"       value={box.orderName || box.orderPickList || '—'} />
        <Row label="Customer"    value={box.customer || '—'} />
        <Row label="Box number"  value={box.boxTotalCount ? `${box.boxNumber} of ${box.boxTotalCount}` : (box.boxNumber || '—')} />
        <Row label="Length"      value={box.length || '—'} />
        <Row label="Pack rate"   value={box.packRate ? `${box.packRate} stems` : '—'} />
        <Row label="Farm"        value={box.farm || '—'} />
        <Row label="Packed"      value={formatDateTime(box.packedOn)} />
        {!box.exactBuckets ? (
          <Text style={s.approxNote}>
            Box-level bucket tags not found — showing all buckets for this order.
          </Text>
        ) : null}
      </Card>

      <Card title={`Source buckets (${box.buckets.length})`}>
        <Text style={s.bunchSub}>Tap a bucket to see its greenhouse → shelf trail.</Text>
        <View style={{ height: 8 }} />
        {box.buckets.length === 0 ? (
          <Text style={s.muted}>No buckets found for this box.</Text>
        ) : (
          box.buckets.map((b, i) => <BucketTraceCard key={`${b.bucket}-${i}`} b={b} />)
        )}
      </Card>

      <Card title="Dispatch">
        <Row label="Sales order"   value={dp.salesOrder || '—'} />
        <Row label="Order ref"     value={dp.orderName || '—'} />
        <Row label="Consignee"     value={dp.consignee || dp.customer || '—'} />
        <Row label="Delivery point" value={dp.deliveryPoint || '—'} />
        <Row label="Freight agent" value={dp.freightAgent || '—'} />
        <Row label="Truck"         value={dp.truck || '—'} />
        {dp.deliveryNote ? <Row label="Delivery note" value={dp.deliveryNote} small /> : null}
        <View style={s.headerRow}>
          <Text style={s.rowLabel}>Status</Text>
          <View style={[s.statusChip, { backgroundColor: dp.delivered ? '#e6f9ee' : '#fff3e0' }]}>
            <Text style={[s.statusChipText, { color: dp.delivered ? '#1a8a3a' : '#9a5a00' }]}>
              {dp.delivered ? 'Delivered' : 'Not delivered'}
            </Text>
          </View>
        </View>
      </Card>
    </>
  );
}

function BucketTraceCard({ b }: { b: BoxBucketTrace }) {
  const [open, setOpen] = useState(false);
  const gh = b.harvest?.greenhouse || '—';
  return (
    <View style={s.bunchRow}>
      <Pressable onPress={() => setOpen((v) => !v)} style={s.bucketHead}>
        <View style={{ flex: 1 }}>
          <Text style={s.bunchId}>{b.bucket.toUpperCase()}</Text>
          <Text style={s.bucketHeadSub}>
            {b.variety || '—'}
            {b.stemLength ? `  ·  ${b.stemLength}` : ''}
            {`  ·  ${gh}`}
          </Text>
        </View>
        <Text style={s.chevron}>{open ? '▲' : '▼'}</Text>
      </Pressable>

      {open ? (
        <View style={s.bucketTrail}>
          {b.harvest ? (
            <TraceStage
              name="Harvest"
              date={b.harvest.date}
              lines={[
                b.harvest.greenhouse,
                b.harvest.harvester ? `by ${b.harvest.harvester}` : '',
                b.harvest.time ? `at ${b.harvest.time}` : '',
                b.harvest.cutStage,
              ]}
            />
          ) : null}
          {b.receiving ? (
            <TraceStage
              name="Receiving"
              date={b.receiving.date}
              lines={[b.receiving.warehouse, b.receiving.time ? `at ${b.receiving.time}` : '']}
            />
          ) : null}
          {b.grading ? (
            <TraceStage
              name="Grading"
              date={b.grading.date}
              lines={[
                b.grading.gradedBy ? `by ${b.grading.gradedBy}` : '',
                b.grading.stemLength ? `length ${b.grading.stemLength}` : '',
                b.grading.bunchId ? `bunch ${b.grading.bunchId}` : '',
              ]}
            />
          ) : null}
          {b.shelving ? (
            <TraceStage
              name="Shelving"
              date={b.shelving.date}
              lines={[
                b.shelving.shelf ? `shelf ${b.shelving.shelf}` : '',
                b.shelving.shelvedBy ? `by ${b.shelving.shelvedBy}` : '',
              ]}
            />
          ) : null}
          {b.picked ? (
            <TraceStage
              name="Picked"
              date={b.picked.date}
              lines={[b.picked.pickedBy ? `by ${b.picked.pickedBy}` : '']}
              isLast
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function TraceStage({
  name,
  date,
  lines,
  isLast,
}: {
  name: string;
  date: string;
  lines: (string | undefined)[];
  isLast?: boolean;
}) {
  const shown = lines.map((l) => (l ?? '').trim()).filter(Boolean);
  return (
    <View style={s.stageRow}>
      <View style={s.spineLine}>
        <View style={s.spineDot} />
        {!isLast && <View style={s.spineTrack} />}
      </View>
      <View style={[s.stageBody, isLast ? null : s.stageBodyGap]}>
        <View style={s.stageHeader}>
          <Text style={s.stageName}>{name}</Text>
          {date ? <Text style={s.stageDate}>{formatDateTime(date)}</Text> : null}
        </View>
        {shown.length ? <Text style={s.stageDetail}>{shown.join('  ·  ')}</Text> : null}
      </View>
    </View>
  );
}

function Snapshot({
  data,
  scannedBunchId,
}: {
  data: TraceabilitySnapshot;
  scannedBunchId: string | null;
}) {
  const headerLabelId = data.kind === 'bunch' && data.bunchId ? data.bunchId : data.bucketId;
  const headerLabelTag = data.kind === 'bunch' ? 'BUNCH' : 'BUCKET';

  const contents = data.contents ?? [];
  // a mixed bucket has no one variety or length its stages should agree on
  const mixed = contents.length > 1;
  const varietyConsensus = mixed ? null : mode(data.stages.map((st) => st.variety.trim()).filter(Boolean));
  const lengthConsensus = mixed ? null : mode(data.stages.map((st) => st.stemLength.trim()).filter(Boolean));

  return (
    <>
      <Card title="Current details">
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.bucketLabel}>{headerLabelTag}</Text>
            <Text style={s.bucketId}>{headerLabelId.toUpperCase() || '—'}</Text>
            {data.kind === 'bunch' && data.bucketId ? (
              <Text style={s.subId}>currently in bucket {data.bucketId.toUpperCase()}</Text>
            ) : data.roseType === 'Spray Roses' && data.sessionSize > 0 ? (
              <Text style={s.subId}>
                {data.sessionSize} bunch{data.sessionSize === 1 ? '' : 'es'} in this bucket
              </Text>
            ) : null}
          </View>
          <WhereNow data={data} />
        </View>
        <View style={s.detailsGap} />
        <Row label="Rose type"   value={data.roseType} />
        {contents.length > 1 ? (
          // a mixed bucket: each variety at each length, then the bucket's stems
          contents.map((c) => (
            <Row
              key={`${c.variety}-${c.stemLength}`}
              label={[c.variety, c.stemLength].filter(Boolean).join(' · ')}
              value={`${c.stems} stems`}
            />
          ))
        ) : (
          <Row label="Variety"     value={data.variety} />
        )}
        <Row label="Farm"        value={data.farm} />
        <Row label="Greenhouse"  value={data.greenhouse} />
        {contents.length > 1 ? null : <Row label="Stem length" value={data.stemLength} />}
        <Row label="Stems"       value={data.numberOfStems != null ? String(Math.round(data.numberOfStems)) : '—'} />
        <Row label="Latest"      value={formatDate(data.date)} />
        {data.batchNo ? <Row label="Session" value={data.batchNo} small /> : null}
      </Card>

      {data.journeys?.current ? (
        <JourneysView journeys={data.journeys} part="current" />
      ) : data.stages.length > 0 && (
        <Card title="Journey">
          {[...data.stages].reverse().map((stage, i, list) => (
            <StageRow
              key={`${stage.stage}-${i}`}
              stage={stage}
              isLast={i === list.length - 1}
              varietyConsensus={varietyConsensus}
              lengthConsensus={lengthConsensus}
            />
          ))}
        </Card>
      )}

      {data.bunches.length > 0 && (
        <MoreInfo count={data.bunches.length} openAtStart={scannedBunchId !== null}>
          {data.bunches.map((bunch) => (
            <BunchRow
              key={bunch.bunchId}
              bunch={bunch}
              sessionVarieties={contents.length ? contents.map((c) => c.variety) : [data.variety]}
              isScanned={scannedBunchId !== null && bunch.bunchId === scannedBunchId}
            />
          ))}
        </MoreInfo>
      )}

      {data.journeys?.current ? <JourneysView journeys={data.journeys} part="earlier" /> : null}
    </>
  );
}

const TONE_COLOR: Record<string, string> = {
  bad: COLORS.danger,
  warn: COLORS.warn,
  good: COLORS.success,
  ok: COLORS.success,
};

/** Where the bucket is: its shelf now -- or, on no shelf, the last shelf it was allocated from -- with the journey's
 *  state under it ("Allocated, not issued"), so the shelf and the state show together. */
function WhereNow({ data }: { data: TraceabilitySnapshot }) {
  const style = STATUS_STYLE[data.status] ?? STATUS_STYLE.Harvested;
  const rawState = data.journeys?.current?.state || '';
  const tone = data.journeys?.current ? TONE_COLOR[data.journeys.current.tone] : undefined;
  // never the allocation record's shelf: it is set at allocation and goes stale when the bucket moves
  const lastShelf = !data.currentShelf ? data.lastShelf || '' : '';
  const shelf = data.currentShelf || lastShelf;
  // the state often names the shelf ("On shelf CHP-G13M"): under that same shelf it just says "On shelf"
  const state = shelf && rawState.toLowerCase().includes(shelf.toLowerCase()) ? 'On shelf' : rawState;
  if (!shelf && !state) {
    return (
      <View style={[s.badge, { backgroundColor: style.bg }]}>
        <Text style={[s.badgeText, { color: style.fg }]}>{data.status}</Text>
      </View>
    );
  }
  return (
    <View style={s.whereNow}>
      {shelf ? (
        <Text style={[s.whereShelf, lastShelf ? s.whereShelfLast : null]} numberOfLines={1}>
          {shelf.toUpperCase()}
        </Text>
      ) : null}
      {lastShelf ? <Text style={s.whereFarm}>Last shelf</Text> : null}
      {state ? (
        <Text style={[s.whereState, { color: tone ?? COLORS.text }]} numberOfLines={2}>
          {state}
        </Text>
      ) : null}
    </View>
  );
}

/** More info: the bunch QR codes' grading, closed until tapped (open at once when a bunch was scanned). */
function MoreInfo({ count, openAtStart, children }: { count: number; openAtStart: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(openAtStart);
  return (
    <Card>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        style={s.jHead}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <View style={{ flex: 1 }}>
          <Text style={s.stageName}>More info</Text>
          <Text style={s.stageDetail}>Bunch QR grading ({count})</Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.textMuted} />
      </Pressable>
      {open ? <View style={{ paddingTop: 8 }}>{children}</View> : null}
    </Card>
  );
}

function JourneysView({ journeys, part }: { journeys: BucketJourneys; part: 'current' | 'earlier' }) {
  const cur = journeys.current as BucketJourney;
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      {part === 'current' ? (
      <Card title={`Journey ${cur.number} · current`}>
        <JourneySteps journey={cur} />
      </Card>
      ) : null}

      {part === 'earlier' && journeys.earlier.length > 0 && (
        <Card title={`Earlier journeys (${journeys.earlier.length} of ${Math.max(journeys.total - 1, journeys.earlier.length)})`}>
          {journeys.earlier.map((j, i) => {
            const expanded = open === j.number;
            return (
              <View key={j.number} style={i > 0 ? s.jDivider : null}>
                <Pressable
                  onPress={() => setOpen(expanded ? null : j.number)}
                  style={s.jHead}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.stageName}>Journey {j.number}</Text>
                    <Text style={s.stageDetail} numberOfLines={2}>
                      {[
                        j.variety,
                        j.startDate
                          ? j.endDate && j.endDate !== j.startDate
                            ? `${formatDate(j.startDate)} – ${formatDate(j.endDate)}`
                            : formatDate(j.startDate)
                          : '',
                        j.state,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.textMuted} />
                </Pressable>
                {expanded ? (
                  <View style={{ paddingTop: 8 }}>
                    <JourneySteps journey={j} />
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
      )}
    </>
  );
}

function JourneySteps({ journey }: { journey: BucketJourney }) {
  if (!journey.steps.length) return <Text style={s.muted}>No steps recorded.</Text>;
  // newest first: where the bucket is now is the first thing read
  const steps = [...journey.steps].reverse();
  return (
    <>
      {steps.map((st, i) => {
        const last = i === steps.length - 1;
        const dot = TONE_COLOR[st.tone];
        return (
          <View key={`${st.t}-${i}`} style={s.stageRow}>
            <View style={s.spineLine}>
              <View style={[s.spineDot, dot ? { backgroundColor: dot } : null]} />
              {!last && <View style={s.spineTrack} />}
            </View>
            <View style={[s.stageBody, last ? null : s.stageBodyGap]}>
              <View style={s.stageHeader}>
                <Text style={s.stageName}>{st.title}</Text>
                {st.t ? <Text style={s.stageDate}>{formatDateTime(st.t)}</Text> : null}
              </View>
              {st.where ? <Text style={s.stageDetail}>{st.where}</Text> : null}
              {st.line ? <Text style={s.stageDetail}>{st.line}</Text> : null}
              {st.who ? <Text style={s.stageWho}>{st.who}</Text> : null}
            </View>
          </View>
        );
      })}
    </>
  );
}

function BunchRow({
  bunch,
  sessionVarieties,
  isScanned,
}: {
  bunch: SessionBunch;
  /** The bucket's varieties: a bunch of any of them belongs (a mixed bucket holds several). */
  sessionVarieties: string[];
  isScanned: boolean;
}) {
  const known = sessionVarieties.map((v) => v.trim().toLowerCase()).filter((v) => v && v !== '—');
  const varietyMismatch =
    bunch.variety.trim() !== '' && known.length > 0 && !known.includes(bunch.variety.trim().toLowerCase());
  const lengthMismatch =
    bunch.stemLength.trim() !== '' &&
    bunch.gradingStemLength.trim() !== '' &&
    bunch.stemLength.trim().toLowerCase() !== bunch.gradingStemLength.trim().toLowerCase();

  return (
    <View style={[s.bunchRow, isScanned && s.bunchRowHighlight]}>
      <View style={s.bunchHeader}>
        <Text style={s.bunchId} numberOfLines={1}>{bunch.bunchId}</Text>
        {bunch.issuedOpl ? (
          <View style={[s.statusChip, { backgroundColor: '#e6f9ee' }]}>
            <Text style={[s.statusChipText, { color: '#1a8a3a' }]}>Issued</Text>
          </View>
        ) : (
          <View style={[s.statusChip, { backgroundColor: '#f4f5f6' }]}>
            <Text style={[s.statusChipText, { color: COLORS.textMuted }]}>In bucket</Text>
          </View>
        )}
      </View>
      <View style={s.bunchMeta}>
        <MetaPill label="Variety" value={bunch.variety || '—'} warn={varietyMismatch} />
        <MetaPill label="Length"  value={bunch.stemLength || '—'} warn={lengthMismatch} />
        <MetaPill label="Size"    value={bunch.bunchSize || '—'} warn={false} />
      </View>
      <View style={s.bunchFooter}>
        <Text style={s.bunchFooterText}>
          {bunch.gradedBy ? `Graded by ${bunch.gradedBy}` : ''}
          {bunch.gradingSe ? `  ·  ${bunch.gradingSe}` : ''}
        </Text>
      </View>
      {bunch.issuedOpl ? <Text style={s.bunchOpl}>{bunch.issuedOpl}</Text> : null}
    </View>
  );
}

function StageRow({
  stage,
  isLast,
  varietyConsensus,
  lengthConsensus,
}: {
  stage: JourneyStage;
  isLast: boolean;
  varietyConsensus: string | null;
  lengthConsensus: string | null;
}) {
  const varietyMismatch =
    varietyConsensus !== null &&
    stage.variety.trim() !== '' &&
    stage.variety.trim() !== varietyConsensus;
  const lengthMismatch =
    lengthConsensus !== null &&
    stage.stemLength.trim() !== '' &&
    stage.stemLength.trim() !== lengthConsensus;

  const whoText =
    stage.who ? `${stage.who}${stage.whoKind === 'payroll' ? ' (payroll)' : ''}` :
    stage.user ? stage.user :
    '—';

  return (
    <View style={s.stageRow}>
      <View style={s.spineLine}>
        <View style={s.spineDot} />
        {!isLast && <View style={s.spineTrack} />}
      </View>

      <View style={[s.stageBody, isLast ? null : s.stageBodyGap]}>
        <View style={s.stageHeader}>
          <Text style={s.stageName}>{stage.stage}</Text>
          {stage.date ? <Text style={s.stageDate}>{formatDate(stage.date)}</Text> : null}
        </View>

        {stage.detail ? <Text style={s.stageDetail}>{stage.detail}</Text> : null}

        <View style={s.stageMeta}>
          {stage.variety ? (
            <MetaPill label="Variety" value={stage.variety} warn={varietyMismatch} />
          ) : null}
          {stage.stemLength ? (
            <MetaPill label="Length" value={stage.stemLength} warn={lengthMismatch} />
          ) : null}
          {stage.qty != null ? (
            <MetaPill label="Stems" value={String(stage.qty)} warn={false} />
          ) : null}
          {stage.harvestTime ? (
            <MetaPill label="Harvest Time" value={stage.harvestTime} warn={false} />
          ) : null}
          {stage.cutStage ? (
            <MetaPill label="Cut Stage" value={stage.cutStage} warn={false} />
          ) : null}
          {stage.receivingTime ? (
            <MetaPill label="Receiving Time" value={stage.receivingTime} warn={false} />
          ) : null}
          {stage.shelvingTime ? (
            <MetaPill label="Shelving Time" value={stage.shelvingTime} warn={false} />
          ) : null}
        </View>

        <View style={s.stageFooter}>
          <Text style={s.stageWho}>{whoText}</Text>
          {stage.doc ? <Text style={s.stageDoc}>{stage.doc}</Text> : null}
        </View>
      </View>
    </View>
  );
}

function MetaPill({ label, value, warn }: { label: string; value: string; warn: boolean }) {
  return (
    <View style={[s.pill, warn && s.pillWarn]}>
      <Text style={[s.pillLabel, warn && s.pillLabelWarn]}>{label}</Text>
      <Text style={[s.pillValue, warn && s.pillValueWarn]}>{value}</Text>
    </View>
  );
}

function Row({ label, value, small }: { label: string; value: string; small?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={[s.rowValue, small && s.rowValueSmall]}>{value || '—'}</Text>
    </View>
  );
}

function mode(values: string[]): string | null {
  if (values.length === 0) return null;
  const counts = new Map<string, number>();
  for (const v of values) {
    const key = v.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const v of values) {
    const c = counts.get(v.toLowerCase()) ?? 0;
    if (c > bestCount) {
      bestCount = c;
      best = v.toLowerCase();
    }
  }
  return best;
}

const DOT = 8;
const TRACK_W = 2;

const s = StyleSheet.create({
  helper:      { fontFamily: fontFamily.regular, fontSize: scaleFont(13), color: COLORS.textMuted },
  muted:       { fontFamily: fontFamily.regular, fontSize: scaleFont(13), color: COLORS.textMuted },
  approxNote:  { fontFamily: fontFamily.regular, marginTop: 8, fontSize: scaleFont(12), color: '#9a5a00', lineHeight: scaleFont(16) },
  bucketHead:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bucketHeadSub: { fontFamily: fontFamily.regular, marginTop: 2, fontSize: scaleFont(12), color: COLORS.textMuted },
  chevron:     { fontFamily: fontFamily.regular, fontSize: scaleFont(11), color: COLORS.textMuted, paddingLeft: 8 },
  bucketTrail: { marginTop: 10 },

  headerRow:   { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bucketLabel: { fontFamily: fontFamily.regular, fontSize: scaleFont(11), color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  bucketId:    { fontFamily: fontFamily.bold, fontSize: scaleFont(20), color: COLORS.text, marginTop: 2, letterSpacing: 1 },
  subId:       { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, marginTop: 4 },
  badge:       { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  shelfBucket: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoBtn:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  infoBtnText: { fontFamily: fontFamily.semiBold, fontSize: scaleFont(12), color: COLORS.text },
  clearBtn:    { backgroundColor: COLORS.danger },
  detailsGap:  { height: 1, backgroundColor: COLORS.border, marginVertical: 12 },
  whereNow:    { alignItems: 'flex-end', maxWidth: '50%', paddingLeft: 12 },
  whereShelf:  { fontFamily: fontFamily.bold, fontSize: scaleFont(20), color: COLORS.primary },
  whereFarm:   { fontFamily: fontFamily.medium, fontSize: scaleFont(12), color: COLORS.textMuted, marginTop: 2 },
  whereState:  { fontFamily: fontFamily.bold, fontSize: scaleFont(13), textAlign: 'right', marginTop: 4 },
  whereShelfLast: { color: COLORS.textMuted },
  badgeText:   { fontFamily: fontFamily.bold, fontSize: scaleFont(13) },

  row:           { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 7 },
  rowLabel:      { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  rowValue:      { fontFamily: fontFamily.regular, fontSize: scaleFont(14), color: COLORS.text, flexShrink: 1, textAlign: 'right' },
  rowValueSmall: { fontFamily: fontFamily.regular, fontSize: scaleFont(11) },

  bunchSub:    { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, lineHeight: scaleFont(16) },

  bunchRow: {
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  bunchRowHighlight: {
    backgroundColor: '#fff8e6',
    borderRadius: 6,
    paddingHorizontal: 6,
  },
  bunchHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  bunchId:     { flexShrink: 1, fontFamily: fontFamily.bold, fontSize: scaleFont(13), color: COLORS.text },
  bunchMeta:   { marginTop: 6, flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  bunchFooter: { marginTop: 6 },
  bunchFooterText: { fontFamily: fontFamily.regular, fontSize: scaleFont(11), color: COLORS.textMuted },
  bunchOpl:    { fontFamily: fontFamily.semiBold, marginTop: 2, fontSize: scaleFont(11), color: '#1a8a3a' },
  statusChip:  { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  statusChipText: { fontFamily: fontFamily.bold, fontSize: scaleFont(10), textTransform: 'uppercase', letterSpacing: 0.3 },

  stageRow:     { flexDirection: 'row', gap: 12 },
  jState:       { fontFamily: fontFamily.bold, fontSize: scaleFont(16) },
  jMeta:        { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, marginTop: 4 },
  jHead:        { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  jDivider:     { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  spineLine:    { width: DOT, alignItems: 'center', paddingTop: 6 },
  spineDot:     { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: COLORS.text },
  spineTrack:   { width: TRACK_W, flex: 1, backgroundColor: COLORS.border, marginTop: 4 },
  stageBody:    { flex: 1, paddingTop: 2 },
  stageBodyGap: { paddingBottom: 16 },
  stageHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  stageName:    { flexShrink: 1, fontFamily: fontFamily.bold, fontSize: scaleFont(14), color: COLORS.text },
  stageDate:    { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted },
  stageDetail:  { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, marginTop: 2 },
  stageMeta:    { marginTop: 6, flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  stageFooter:  {
    marginTop: 6,
    gap: 2,
  },
  stageWho:     { fontFamily: fontFamily.regular, fontSize: scaleFont(11), color: COLORS.textMuted },
  stageDoc:     { fontFamily: fontFamily.regular, fontSize: scaleFont(10), color: COLORS.textMuted, fontStyle: 'italic' },

  pill:         {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#f4f5f6',
    flexDirection: 'row',
    gap: 5,
    alignItems: 'baseline',
    maxWidth: '100%',
  },
  pillWarn:     { backgroundColor: '#fde8ec' },
  pillLabel:    { fontFamily: fontFamily.regular, fontSize: scaleFont(10), color: COLORS.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 },
  pillLabelWarn:{ color: '#9a1f33' },
  pillValue:    { flexShrink: 1, fontFamily: fontFamily.semiBold, fontSize: scaleFont(12), color: COLORS.text },
  pillValueWarn:{ color: '#9a1f33' },

  nextBtnWrap:  { marginTop: 16 },
});
