import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { Screen } from '@/src/core/ui/Screen';
import { Card, Alert } from '@/src/core/ui/Card';
import { Segmented } from '@/src/core/ui/Segmented';
import { Skeleton } from '@/src/core/ui/Skeleton';
import { Button } from '@/src/core/ui/Button';
import { useToast } from '@/src/core/ui/Toast';
import { ScanField } from '@/src/core/scanning/ScanField';
import {
  karenBucketTransfersRepository,
  type ReceivedTrolley,
  type TrolleyArrival,
  type TrolleyBucket,
} from '@/src/tenants/karen/repository/karen-bucket-transfers-repository';
import {
  useKarenBucketTransfersStore,
  type TransferTab,
  type TransferGroup,
} from '@/src/tenants/karen/state/karen-bucket-transfers-store';
import { borderRadius, COLORS, fontFamily, fontSize, spacing, scaleFont } from '@/src/core/theme';

const GREEN = '#12B76A';
const GREEN_BG = '#ECFDF3';
const AMBER = '#B54708';
const AMBER_BG = '#FFFAEB';

// Order-level label per the coldroom's mental model: nothing shelved yet = still
// coming in; some shelved = it's here and being put away; all shelved = done.
const STATUS_LABEL: Record<TransferGroup['status'], string> = {
  none: 'Incoming',
  progress: 'Arrived · shelving',
  ready: 'Ready to issue',
  issued: 'Issued',
};

function prettyDate(iso: string): string {
  try {
    return format(new Date(iso + 'T00:00:00'), 'EEE, d MMM');
  } catch {
    return iso;
  }
}

export function KarenBucketTransfersScreen() {
  const {
    date,
    tab,
    groups,
    loading,
    error,
    loaded,
    setTab,
    stepDate,
    load,
    arriving,
    trolley,
    scanArrival,
    closeTrolley,
    received,
    loadReceived,
    reopenTrolley,
    submitCount,
  } = useKarenBucketTransfersStore();
  const onCount = async (n: number) => {
    const r = await submitCount(n);
    if (r.ok) showSuccess(r.message);
    else showError(r.message);
  };
  const { showSuccess, showError, showInfo } = useToast();
  const onScan = async (raw: string) => {
    const r = await scanArrival(raw);
    if (!r.ok) showError(r.message);
    else if (r.info) showInfo(r.message);
    else showSuccess(r.message);
  };

  useEffect(() => {
    loadReceived();
  }, [loadReceived]);

  const onReopen = async (id: string) => {
    const r = await reopenTrolley(id);
    if (!r.ok) showError(r.message);
  };

  useEffect(() => {
    load();
  }, [load]);

  // Not shelved / Shelved count BUCKETS by each bucket's own state, once each (a bucket split
  // over varieties or lines is one bucket; issued ones are done); a tab lists every order with a
  // bucket in that state. Trolleys counts today's received trolleys.
  const counts = useMemo(() => {
    const c = { none: new Set<string>(), progress: new Set<string>() };
    for (const g of groups)
      for (const [id, t] of bucketTabs(g)) if (t === 'none' || t === 'progress') c[t].add(`${g.oplName}|${id}`);
    return { none: c.none.size, progress: c.progress.size, trolleys: received.length };
  }, [groups, received.length]);

  const visible = useMemo(() => groups.filter((g) => [...bucketTabs(g).values()].includes(tab)), [groups, tab]);

  return (
    <Screen
      title="Bucket Transfers"
      onRefresh={load}
      headerRight={
        <Pressable
          style={s.headerBtn}
          hitSlop={6}
          onPress={load}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Refresh"
        >
          {loading ? (
            <ActivityIndicator size="small" color={COLORS.text} />
          ) : (
            <Ionicons name="refresh" size={20} color={COLORS.text} />
          )}
        </Pressable>
      }
    >
      {/* Delivery-date stepper (single day; defaults to tomorrow). */}
      <View style={s.dateRow}>
        <Pressable onPress={() => stepDate(-1)} hitSlop={8} style={s.dateBtn}>
          <Ionicons name="chevron-back" size={20} color={COLORS.text} />
        </Pressable>
        <View style={s.dateCenter}>
          <Text style={s.dateLabel}>Delivery date</Text>
          <Text style={s.dateValue}>{prettyDate(date)}</Text>
        </View>
        <Pressable onPress={() => stepDate(1)} hitSlop={8} style={s.dateBtn}>
          <Ionicons name="chevron-forward" size={20} color={COLORS.text} />
        </Pressable>
      </View>

      {/* Arrival: the trolley off the truck, then each of its buckets -- a bucket arrives when scanned. */}
      <View style={s.scanRow}>
        <View style={{ flex: 1 }}>
          <ScanField
            onScan={onScan}
            placeholder={
              !trolley
                ? 'Scan trolley that arrived'
                : trolley.mode === 'scan'
                  ? `Scan each received bucket off ${trolley.trolley}`
                  : trolley.mode === 'confirm'
                    ? `Scan one bucket off ${trolley.trolley} to confirm`
                    : `Trolley ${trolley.trolley} open`
            }
          />
        </View>
      </View>
      {/* Short labels with the count underneath (as on Bucket Requests). */}
      <Segmented
        radius={10}
        value={tab}
        onChange={(v) => {
          setTab(v as TransferTab);
          if (trolley) closeTrolley();
          if (v === 'trolleys') loadReceived();
        }}
        options={[
          { value: 'trolleys', label: 'Trolleys', count: counts.trolleys },
          { value: 'none', label: 'Not shelved', count: counts.none },
          { value: 'progress', label: 'Shelved', count: counts.progress },
        ]}
      />

      {arriving && !trolley ? (
        <Card>
          <View style={s.hd}>
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton width="45%" height={16} />
              <Skeleton width="65%" height={11} />
            </View>
            <Skeleton width={72} height={30} radius={10} />
          </View>
          <Skeleton height={44} style={{ marginTop: spacing.md }} />
          {[0, 1, 2].map((i) => (
            <View key={i} style={[s.bRow, { marginTop: spacing.sm }]}>
              <Skeleton width={34} height={12} />
              <Skeleton width="35%" height={14} />
              <View style={{ flex: 1 }} />
              <Skeleton width={70} height={14} />
            </View>
          ))}
        </Card>
      ) : trolley ? (
        <TrolleyCard t={trolley} onClose={closeTrolley} onCount={onCount} busy={arriving} />
      ) : tab === 'trolleys' ? (
        received.length ? (
          <ReceivedTrolleys list={received} onReopen={onReopen} busy={arriving} />
        ) : (
          <Card>
            <View style={s.empty}>
              <Ionicons name="albums-outline" size={26} color={COLORS.textMuted} />
              <Text style={s.emptyTitle}>No trolleys received today</Text>
            </View>
          </Card>
        )
      ) : (
        <>
          {error ? <Alert tone="danger">{error}</Alert> : null}

          {loading && groups.length === 0
            ? [0, 1, 2].map((i) => (
                <Card key={i}>
                  <View style={s.hd}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Skeleton width="50%" height={14} />
                      <Skeleton width="70%" height={10} />
                    </View>
                    <Skeleton width={84} height={22} radius={10} />
                  </View>
                  <View style={[s.subRow, { marginTop: spacing.md }]}>
                    <Skeleton width={90} height={20} radius={10} />
                    <Skeleton width={70} height={12} />
                  </View>
                  <Skeleton height={36} style={{ marginTop: spacing.md }} />
                  <Skeleton height={36} style={{ marginTop: spacing.sm }} />
                </Card>
              ))
            : null}

          {loaded && !loading && visible.length === 0 && !error ? (
            <Card>
              <View style={s.empty}>
                <Ionicons name="cube-outline" size={26} color={COLORS.textMuted} />
                <Text style={s.emptyTitle}>Nothing here</Text>
                <Text style={s.emptyHint}>
                  No orders in “{tabTitle(tab)}” for {prettyDate(date)}.
                </Text>
              </View>
            </Card>
          ) : null}

          {visible.map((g) => (
            <OrderCard key={g.oplName} g={g} />
          ))}
        </>
      )}
    </Screen>
  );
}

/** Each bucket of an order not issued yet, and the tile it counts on: not shelved (coming or
 *  arrived) or shelved. */
function bucketTabs(g: TransferGroup): Map<string, TransferTab> {
  const state = new Map<string, { shelved: boolean; issued: boolean }>();
  for (const b of g.buckets) {
    const id = b.bucketId.toUpperCase();
    const cur = state.get(id) ?? { shelved: false, issued: false };
    state.set(id, { shelved: cur.shelved || b.shelved, issued: cur.issued || b.issued });
  }
  const out = new Map<string, TransferTab>();
  for (const [id, x] of state) {
    if (!x.issued) out.set(id, x.shelved ? 'progress' : 'none');
  }
  return out;
}

function tabTitle(tab: TransferTab): string {
  return tab === 'progress' ? 'Shelved' : tab === 'trolleys' ? 'Trolleys' : 'Not shelved';
}

function OrderCard({ g }: { g: TransferGroup }) {
  const { receiving, receiveQualityB } = useKarenBucketTransfersStore();
  const { showSuccess, showError } = useToast();
  // Quality B: the buckets on the truck are received in one go -- no shelving, no scanning
  const pending = g.qualityB ? Math.max(0, g.total - Math.max(g.shelvedCount, g.issuedCount)) : 0;
  const onReceive = async () => {
    const r = await receiveQualityB(g.oplName);
    if (r.ok) showSuccess(r.message);
    else showError(r.message);
  };
  const label = g.status === 'none' && g.arrivedCount > 0 ? 'Arrived' : STATUS_LABEL[g.status];
  const labelTone = g.status === 'ready' ? { fg: GREEN, bg: GREEN_BG } : { fg: AMBER, bg: AMBER_BG };
  return (
    <Card>
      <View style={s.hd}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {/* Its place in the schedule: shelved at the hub in sequence, like it moves. */}
          <View style={s.seqRow}>
            <Text style={[s.seqChip, !g.schedule && s.seqChipNone]}>
              {g.schedule ? `${g.team || 'Team'} #${g.schedule}` : 'Not scheduled'}
            </Text>
            {g.qualityB ? <Text style={s.qbChip}>Quality B</Text> : null}
            {g.shelveNext ? <Text style={s.nextChip}>Shelve next</Text> : null}
          </View>
          <Text style={s.order} numberOfLines={1}>
            {g.orderName}
          </Text>
          <Text style={s.meta} numberOfLines={1}>
            {[g.customer, g.farm].filter(Boolean).join(' · ') || '—'}
          </Text>
        </View>
        <View style={[s.statusTag, { backgroundColor: labelTone.bg }]}>
          <Text style={[s.statusTxt, { color: labelTone.fg }]}>{label}</Text>
        </View>
      </View>

      <View style={s.subRow}>
        <Text style={s.count}>
          {g.qualityB
            ? `${g.total - pending}/${g.total} received`
            : `${g.arrivedCount}/${g.total} arrived · ${g.shelvedCount} shelved`}
        </Text>
      </View>

      {pending > 0 ? (
        <Button
          label={`Received ${pending} bucket${pending === 1 ? '' : 's'}`}
          iconLeft="checkmark-done-outline"
          onPress={onReceive}
          loading={receiving === g.oplName}
          disabled={!!receiving}
        />
      ) : null}

      <View style={s.divider} />

      {g.buckets.map((b, i) => {
        const meta = [b.variety, b.stems != null ? `${Math.round(b.stems)} stems` : null, b.stemLength]
          .filter(Boolean)
          .join(' · ');
        return (
          // A bucket can sit on more than one pick row of the same order
          // (e.g. split or re-picked), so its id alone is not a unique key.
          <View key={`${b.bucketId}-${i}`} style={s.bRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.bId} numberOfLines={1}>
                {b.bucketId}
              </Text>
              {meta ? (
                <Text style={s.bMeta} numberOfLines={1}>
                  {meta}
                </Text>
              ) : null}
            </View>
            <ShelfPill shelved={b.shelved} arrived={b.arrived} />
          </View>
        );
      })}
    </Card>
  );
}

type OrderRun = { key: string; seq: number; order: string; buckets: TrolleyBucket[] };

/** A team's buckets per order, in packing sequence: each order's name heads its buckets. */
function byOrder(buckets: TrolleyBucket[]): OrderRun[] {
  const runs: OrderRun[] = [];
  for (const b of buckets) {
    const order = b.orders[0] || '';
    const key = `${b.sequence}|${order}`;
    const last = runs[runs.length - 1];
    if (last && last.key === key) last.buckets.push(b);
    else runs.push({ key, seq: b.sequence, order, buckets: [b] });
  }
  return runs;
}

function OrderHead({ run }: { run: OrderRun }) {
  return (
    <View style={s.orderHead}>
      <Text style={s.orderHeadSeq}>{run.seq ? `#${run.seq}` : '—'}</Text>
      <Text style={s.orderHeadName} numberOfLines={1}>
        {run.order || 'No order'}
      </Text>
      <Text style={s.count}>{run.buckets.length}</Text>
    </View>
  );
}

function TrolleyCard({
  t,
  onClose,
  onCount,
  busy,
}: {
  t: TrolleyArrival;
  onClose: () => void;
  onCount: (n: number) => void;
  busy: boolean;
}) {
  const done = t.mode === 'done';
  const left = Math.max(0, t.total - t.arrived);
  const [countText, setCountText] = useState('');
  const n = countText === '' ? null : parseInt(countText, 10);
  return (
    <Card>
      <View style={s.hd}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.order} numberOfLines={1}>
            Trolley {t.trolley}
          </Text>
          <Text style={s.meta} numberOfLines={2}>
            {[t.farms.length ? `From ${t.farms.join(', ')}` : null, `${t.arrived}/${t.total} arrived`]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Button
          label={done ? 'Done' : 'Close'}
          variant={done ? undefined : 'outline'}
          size="sm"
          iconLeft={done ? 'checkmark-done-outline' : 'close'}
          onPress={onClose}
        />
      </View>
      {t.mode === 'count' ? (
        <View style={s.countBox}>
          <Text style={s.countLabel}>Loaded {left} · buckets received physically</Text>
          <View style={s.countRow}>
            <TextInput
              value={countText}
              onChangeText={(v) => setCountText(v.replace(/[^0-9]/g, '').slice(0, 4))}
              keyboardType="number-pad"
              placeholder={String(left)}
              placeholderTextColor={COLORS.textMuted}
              style={s.countInput}
            />
            <Button
              label={n === left ? 'All received' : 'Confirm'}
              size="sm"
              iconLeft="checkmark-outline"
              disabled={busy || n === null || n > left}
              loading={busy}
              onPress={() => n !== null && onCount(n)}
            />
          </View>
        </View>
      ) : t.mode === 'scan' ? (
        <View style={s.countBox}>
          <Text style={s.countLabel}>
            {t.counted ?? 0} received · {t.arrived}/{t.total} in · scan each received bucket
          </Text>
        </View>
      ) : t.mode === 'confirm' ? (
        <View style={s.countBox}>
          <Text style={s.countLabel}>All {t.counted ?? left} received · scan one bucket to confirm</Text>
        </View>
      ) : null}
      {t.teams.map((team) => (
        <View key={team.team || '-'} style={{ marginTop: spacing.sm }}>
          <View style={s.subRow}>
            <Text style={[s.seqChip, !team.team && s.seqChipNone]}>{team.team || 'Not scheduled'}</Text>
            <Text style={s.count}>
              {team.arrived}/{team.total}
            </Text>
          </View>
          {byOrder(team.buckets).map((run) => (
            <View key={run.key}>
              <OrderHead run={run} />
              {run.buckets.map((b) => (
                <View key={b.bucket} style={s.bRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.bId} numberOfLines={1}>
                      {b.bucket}
                    </Text>
                    <Text style={s.bMeta} numberOfLines={2}>
                      {[b.stemLength, b.stems ? `${Math.round(b.stems)} stems` : null, b.orders.slice(1).join(', ')]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <View style={s.tRight}>
                    <Text style={s.tVariety} numberOfLines={2}>
                      {b.variety || '—'}
                    </Text>
                    <View style={[s.pill, b.arrived ? s.pillShelved : s.pillNot]}>
                      <Ionicons
                        name={b.arrived ? 'checkmark-circle' : 'ellipse-outline'}
                        size={13}
                        color={b.arrived ? GREEN : COLORS.textMuted}
                      />
                      <Text style={[s.pillTxt, { color: b.arrived ? GREEN : COLORS.textMuted }]}>
                        {b.shelved ? 'Shelved' : b.arrived ? 'Arrived' : 'To scan'}
                      </Text>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
    </Card>
  );
}

function ReceivedTrolleys({
  list,
  onReopen,
  busy,
}: {
  list: ReceivedTrolley[];
  onReopen: (id: string) => void;
  busy: boolean;
}) {
  // One trolley's buckets open at a time, loaded into its own row -- the page is not reloaded.
  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TrolleyArrival | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const toggle = async (id: string) => {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    setDetail(null);
    setErr(null);
    setFetching(true);
    try {
      const r = await karenBucketTransfersRepository.trolleyBuckets(id);
      if (r.kind === 'ok') {
        setDetail({
          trolley: r.trolley,
          farms: r.farms,
          teams: r.teams,
          total: r.total,
          arrived: r.arrived,
          mode: 'done',
          counted: null,
        });
      } else setErr(r.message);
    } catch {
      setErr('Could not load the buckets.');
    } finally {
      setFetching(false);
    }
  };
  return (
    <View style={s.receivedList}>
      {list.map((t) => {
        const open = openId === t.trolley;
        return (
          <View key={t.trolley}>
            <Pressable
              style={s.receivedItem}
              onPress={() => toggle(t.trolley)}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
            >
              <Text style={s.bId} numberOfLines={1}>
                {t.trolley}
              </Text>
              <Text style={[s.bMeta, s.receivedFarm]} numberOfLines={1}>
                {t.farms.length ? t.farms.join(', ') : '—'}
              </Text>
              <Text style={[s.count, t.total > 0 && t.arrived >= t.total ? { color: GREEN } : null]}>
                {t.arrived}/{t.total} arrived
              </Text>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={COLORS.textMuted} />
            </Pressable>
            {open ? (
              <View style={s.receivedDetail}>
                {fetching ? (
                  <View style={{ gap: spacing.sm, paddingTop: spacing.sm }}>
                    <Skeleton width="40%" height={12} />
                    {[0, 1, 2, 3].map((i) => (
                      <View key={i} style={s.bRow}>
                        <Skeleton width={34} height={12} />
                        <Skeleton width="35%" height={14} />
                        <View style={{ flex: 1 }} />
                        <Skeleton width={70} height={14} />
                      </View>
                    ))}
                  </View>
                ) : err ? (
                  <Text style={s.bMeta}>{err}</Text>
                ) : detail ? (
                  <>
                    <View style={[s.subRow, { justifyContent: 'flex-end' }]}>
                      {detail.arrived < detail.total ? (
                        <Button
                          label="Scan in"
                          size="sm"
                          variant="outline"
                          iconLeft="scan-outline"
                          disabled={busy}
                          onPress={() => onReopen(t.trolley)}
                        />
                      ) : null}
                    </View>
                    {detail.teams.map((team) => (
                      <View key={team.team || '-'} style={{ marginTop: spacing.sm }}>
                        <View style={s.subRow}>
                          <Text style={[s.seqChip, !team.team && s.seqChipNone]}>{team.team || 'Not scheduled'}</Text>
                          <Text style={s.count}>
                            {team.arrived}/{team.total}
                          </Text>
                        </View>
                        {byOrder(team.buckets).map((run) => (
                          <View key={run.key}>
                            <OrderHead run={run} />
                            {run.buckets.map((b) => (
                              <View key={b.bucket} style={s.bRow}>
                                <Text style={[s.bId, { flex: 1 }]} numberOfLines={1}>
                                  {b.bucket}
                                </Text>
                                <Text style={s.tVariety} numberOfLines={1}>
                                  {b.variety || '—'}
                                </Text>
                                <Text
                                  style={[
                                    s.pillTxt,
                                    { color: b.arrived ? GREEN : COLORS.textMuted, minWidth: 56, textAlign: 'right' },
                                  ]}
                                >
                                  {b.shelved ? 'Shelved' : b.arrived ? 'Arrived' : 'To scan'}
                                </Text>
                              </View>
                            ))}
                          </View>
                        ))}
                      </View>
                    ))}
                  </>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function ShelfPill({ shelved, arrived }: { shelved: boolean; arrived: boolean }) {
  const here = arrived && !shelved;
  const color = shelved ? GREEN : here ? AMBER : COLORS.textMuted;
  return (
    <View style={[s.pill, shelved ? s.pillShelved : here ? s.pillArrived : s.pillNot]}>
      <Ionicons
        name={shelved ? 'checkmark-circle' : here ? 'download-outline' : 'ellipse-outline'}
        size={13}
        color={color}
      />
      <Text style={[s.pillTxt, { color }]}>{shelved ? 'Shelved' : here ? 'Arrived' : 'Not shelved'}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: borderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  dateBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenter: { alignItems: 'center' },
  dateLabel: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.xs,
    color: COLORS.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  dateValue: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.md,
    color: COLORS.text,
    marginTop: 2,
  },
  hd: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  seqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 3,
  },
  seqChip: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.xs,
    color: COLORS.text,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  seqChipNone: { fontFamily: fontFamily.medium, color: COLORS.textMuted },
  qbChip: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.xs,
    color: AMBER,
    backgroundColor: AMBER_BG,
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  nextChip: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.xs,
    color: '#fff',
    backgroundColor: GREEN,
    borderRadius: borderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  order: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  meta: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.xs,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  statusTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
  },
  statusTxt: { fontFamily: fontFamily.bold, fontSize: scaleFont(11) },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  count: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.xs,
    color: COLORS.textSecondary,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: COLORS.border,
    marginVertical: spacing.sm,
  },
  bRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  bId: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  bMeta: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.xs,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: borderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillShelved: { backgroundColor: GREEN_BG, borderColor: '#ABEFC6' },
  pillNot: { backgroundColor: COLORS.surfaceAlt, borderColor: COLORS.border },
  pillArrived: { backgroundColor: AMBER_BG, borderColor: '#FEDF89' },
  tVariety: {
    fontFamily: fontFamily.bold,
    fontSize: fontSize.sm,
    color: COLORS.text,
    textAlign: 'right',
  },
  tRight: { alignItems: 'flex-end', gap: 4, maxWidth: '45%' },
  countBox: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: COLORS.surfaceAlt,
    gap: spacing.xs,
  },
  countLabel: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  countRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  countInput: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    fontFamily: fontFamily.bold,
    fontSize: fontSize.md,
    color: COLORS.text,
    backgroundColor: COLORS.surface,
  },
  receivedBox: {
    borderRadius: borderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  receivedDetail: {
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
  },
  receivedList: {
    borderRadius: borderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  receivedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
  },
  receivedFarm: { flex: 1, textAlign: 'right', marginTop: 0 },
  receivedTxt: {
    flex: 1,
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  receivedItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  orderHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  orderHeadSeq: { fontFamily: fontFamily.bold, fontSize: fontSize.xs, color: COLORS.textSecondary, minWidth: 34 },
  orderHeadName: { flex: 1, fontFamily: fontFamily.bold, fontSize: fontSize.sm, color: COLORS.text },
  seqNo: {
    width: 34,
    fontFamily: fontFamily.bold,
    fontSize: fontSize.xs,
    color: COLORS.textSecondary,
  },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  pillTxt: { fontFamily: fontFamily.semiBold, fontSize: fontSize.xs },
  empty: { alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs },
  emptyTitle: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.md,
    color: COLORS.text,
  },
  emptyHint: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.sm,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
