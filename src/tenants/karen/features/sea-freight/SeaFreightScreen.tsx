import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Screen } from "@/src/core/ui/Screen";
import { Alert } from "@/src/core/ui/Card";
import { ProgressBar } from "@/src/core/ui/ProgressBar";
import { Segmented } from "@/src/core/ui/Segmented";
import { Button } from "@/src/core/ui/Button";
import { Input } from "@/src/core/ui/Input";
import { useToast } from "@/src/core/ui/Toast";
import { ScanField, type ScanFieldHandle } from "@/src/core/scanning/ScanField";
import { focusWhenReady } from "@/src/core/scanning/focus";
import { useUserStation } from "@/src/core/tenant/user-station";
import {
  COLORS,
  borderRadius,
  fontFamily,
  fontSize,
  spacing,
} from "@/src/core/theme";
import { mapAxiosError } from "@/src/core/api/client";
import {
  karenSeaFreightApi,
  type SeaFreightOrder,
  type SeaFreightQcBucket,
} from "@/src/tenants/karen/api/karen-sea-freight-api";
import { karenReceivingRepository } from "@/src/tenants/karen/repository/karen-receiving-repository";

const fmt = (n: number) => Math.round(n).toLocaleString();

/** Bucket id from a scan: {"<id>": "bucket"}, {"bucket_id": …}, {"id": …} or a bare id. */
function bucketFromScan(raw: string): string {
  const t = (raw || "").trim();
  const legacy = karenReceivingRepository.extractBucketIdFromScan(t);
  if (legacy) return legacy;
  if (!t.startsWith("{")) return t;
  try {
    const p = JSON.parse(t) as Record<string, unknown>;
    if (typeof p.bucket_id === "string") return p.bucket_id.trim();
    if (typeof p.id === "string") return p.id.trim();
  } catch {
    // not JSON after all
  }
  return "";
}

type Mode = "receive" | "qc" | "load" | "arrive";

/** Sea freight orders planned to this farm. Receive: a scan receives a bucket harvested for one into the farm's
 *  receiving cold store, carrying its order and line. Load: a received bucket is scanned onto the truck to the
 *  order's sales farm. Arrive: at the sales farm, a bucket off the truck is scanned in. Never shelved. */
export function KarenSeaFreightScreen() {
  const { station } = useUserStation();
  const farm = station?.userFarm || null;
  const [orders, setOrders] = useState<SeaFreightOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<Mode>("receive");
  const [qcBucket, setQcBucket] = useState<SeaFreightQcBucket | null>(null);
  const [reason, setReason] = useState("");
  const scanRef = useRef<ScanFieldHandle>(null);
  const { showSuccess, showError } = useToast();
  const insets = useSafeAreaInsets();

  const load = useCallback(async () => {
    try {
      setOrders(await karenSeaFreightApi.buckets(farm));
      setError(null);
    } catch (err) {
      setError(mapAxiosError(err).message);
    } finally {
      setLoading(false);
    }
  }, [farm]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const same = (a: string, b: string | null) =>
    !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const all = orders.flatMap((o) => o.buckets);
  const here = all.filter((b) => !farm || same(b.farm, farm));
  const incoming = all.filter((b) => b.remote && same(b.hub, farm));
  const toReceive = here.filter((b) => !b.received).length;
  const toQc = here.filter((b) => b.received && !b.qc).length;
  const toLoad = here.filter(
    (b) => b.received && b.remote && !b.loaded && b.qc === "Accepted",
  ).length;
  const toArrive = incoming.filter((b) => b.loaded && !b.arrived).length;
  const modes: { value: Mode; label: string; count: number }[] = [
    { value: "receive", label: "Receive", count: toReceive },
    { value: "qc", label: "QC", count: toQc },
    ...(here.some((b) => b.remote)
      ? [{ value: "load" as Mode, label: "Load", count: toLoad }]
      : []),
    ...(incoming.length
      ? [{ value: "arrive" as Mode, label: "Arrive", count: toArrive }]
      : []),
  ];
  const waiting =
    { receive: toReceive, qc: toQc, load: toLoad, arrive: toArrive }[mode] >
      0 && !qcBucket;
  useFocusEffect(
    useCallback(() => {
      if (waiting) focusWhenReady(scanRef);
    }, [waiting]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const onScan = async (raw: string) => {
    const id = bucketFromScan(raw);
    scanRef.current?.clear();
    if (!id) {
      showError("That is not a bucket QR code.");
      return;
    }
    const o = orders.find((x) =>
      x.buckets.some((b) => b.bucket.toLowerCase() === id.toLowerCase()),
    );
    const b = o?.buckets.find(
      (x) => x.bucket.toLowerCase() === id.toLowerCase(),
    );
    if (!o || !b) {
      showError(`Bucket ${id} is not on a sea freight order.`);
      return;
    }
    if (mode === "load") {
      await loadBucket(o, b);
      return;
    }
    if (mode === "qc") {
      setBusy(true);
      try {
        setQcBucket(await karenSeaFreightApi.qcBucket(b.bucket));
        setReason("");
      } catch (err) {
        showError(mapAxiosError(err).message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (mode === "arrive") {
      await arriveBucket(o, b);
      return;
    }
    if (b.received) {
      showError(`Bucket ${b.bucket} is already received.`);
      return;
    }
    setBusy(true);
    try {
      const out = await karenReceivingRepository.submit(b.bucket, null, true);
      if (out.kind === "received") {
        showSuccess(`${b.bucket} received · ${o.orderName || o.customer}`);
      } else if (out.kind === "already_received") {
        showError(`Bucket ${b.bucket} is already received.`);
      } else {
        showError(out.message);
      }
      await load();
    } catch (err) {
      showError(mapAxiosError(err).message);
    } finally {
      setBusy(false);
      focusWhenReady(scanRef);
    }
  };

  const loadBucket = async (
    o: SeaFreightOrder,
    b: SeaFreightOrder["buckets"][number],
  ) => {
    if (!b.received) {
      showError(`Bucket ${b.bucket} is not received yet.`);
      return;
    }
    if (!b.remote) {
      showError(
        `Bucket ${b.bucket} is already at ${b.hub || "the sales farm"}.`,
      );
      return;
    }
    if (b.loaded) {
      showError(`Bucket ${b.bucket} is already loaded.`);
      return;
    }
    setBusy(true);
    try {
      const r = await karenSeaFreightApi.load(b.bucket, farm);
      showSuccess(
        `${b.bucket} loaded for ${r.to_farm} · ${o.orderName || o.customer}`,
      );
      await load();
    } catch (err) {
      showError(mapAxiosError(err).message);
    } finally {
      setBusy(false);
      focusWhenReady(scanRef);
    }
  };

  const decide = async (decision: "Accepted" | "Rejected") => {
    if (!qcBucket) return;
    setBusy(true);
    try {
      await karenSeaFreightApi.qc(qcBucket.bucket, decision, reason, farm);
      showSuccess(`${qcBucket.bucket} ${decision.toLowerCase()}`);
      setQcBucket(null);
      await load();
    } catch (err) {
      showError(mapAxiosError(err).message);
    } finally {
      setBusy(false);
      focusWhenReady(scanRef);
    }
  };

  const arriveBucket = async (
    o: SeaFreightOrder,
    b: SeaFreightOrder["buckets"][number],
  ) => {
    if (!b.remote || !same(b.hub, farm)) {
      showError(`Bucket ${b.bucket} does not come to ${farm}.`);
      return;
    }
    if (!b.loaded) {
      showError(`Bucket ${b.bucket} was not loaded at ${b.farm}.`);
      return;
    }
    if (b.arrived) {
      showError(`Bucket ${b.bucket} has already arrived.`);
      return;
    }
    setBusy(true);
    try {
      await karenSeaFreightApi.arrive(b.bucket, farm);
      showSuccess(
        `${b.bucket} arrived from ${b.farm} · ${o.orderName || o.customer}`,
      );
      await load();
    } catch (err) {
      showError(mapAxiosError(err).message);
    } finally {
      setBusy(false);
      focusWhenReady(scanRef);
    }
  };

  return (
    <Screen
      title="Sea Freight"
      loading={loading && orders.length === 0}
      error={error}
      onRetry={load}
      scroll={false}
      contentPadded={false}
    >
      <View style={s.pinned}>
        {!loading && !error && orders.length === 0 ? (
          <Alert tone="info">No open sea freight orders.</Alert>
        ) : null}
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setQcBucket(null);
          }}
          options={modes}
        />
        {waiting ? (
          <ScanField
            ref={scanRef}
            label={
              {
                receive: "Scan bucket to receive",
                qc: "Scan bucket to QC",
                load: "Scan bucket to load",
                arrive: "Scan bucket off the truck",
              }[mode]
            }
            onScan={onScan}
            placeholder="Scan bucket QR"
            editable={!busy}
          />
        ) : null}
        {mode === "qc" && qcBucket ? (
          <View style={s.order}>
            <Text style={s.title}>
              {qcBucket.orderName || qcBucket.customer}
            </Text>
            <Text style={s.sub}>
              {[
                qcBucket.bucket,
                qcBucket.variety,
                qcBucket.stemLength,
                `${fmt(qcBucket.stems)} stems`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            <Input label="Reason" value={reason} onChangeText={setReason} />
            <View style={s.qcActions}>
              <View style={{ flex: 1 }}>
                <Button
                  label="Reject"
                  variant="outline"
                  iconLeft="close-circle-outline"
                  onPress={() => decide("Rejected")}
                  loading={busy}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  label="Accept"
                  iconLeft="checkmark-circle-outline"
                  onPress={() => decide("Accepted")}
                  loading={busy}
                />
              </View>
            </View>
          </View>
        ) : null}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          s.list,
          { paddingBottom: spacing.xxl + insets.bottom },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={COLORS.text}
            colors={[COLORS.text]}
          />
        }
      >
        {orders.map((o) => (
          <OrderCard key={o.name} order={o} />
        ))}
      </ScrollView>
    </Screen>
  );
}

function OrderCard({ order: o }: { order: SeaFreightOrder }) {
  const [open, setOpen] = useState(false);
  const received = o.buckets.filter((b) => b.received).length;
  const remote = o.buckets.filter((b) => b.remote);
  const loaded = remote.filter((b) => b.loaded).length;
  return (
    <View style={s.order}>
      <View style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{o.orderName || o.customer}</Text>
          <Text style={s.sub}>
            {[o.orderName ? o.customer : "", `Delivery ${o.deliveryDate}`]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <StatusPill order={o} />
      </View>

      <View style={s.totals}>
        <Total label="Planned" value={o.plannedStems} />
        <Total label="Harvested" value={o.harvestedStems} />
        <Total label="Received" value={o.receivedStems} />
      </View>

      {o.lines.map((l) => (
        <View key={l.soItem} style={s.line}>
          <View style={s.lineHead}>
            <Text style={s.lineTitle} numberOfLines={1}>
              {[l.variety, l.stemLength].filter(Boolean).join(" · ")}
            </Text>
            <Text
              style={s.lineQty}
            >{`${fmt(l.receivedStems)} / ${fmt(l.harvestedStems)} / ${fmt(l.plannedStems)}`}</Text>
          </View>
          <ProgressBar
            value={l.plannedStems > 0 ? l.receivedStems / l.plannedStems : 0}
          />
        </View>
      ))}

      {o.buckets.length ? (
        <View style={s.receive}>
          <Pressable
            style={s.receiveHead}
            onPress={() => setOpen((v) => !v)}
            hitSlop={6}
          >
            <Text style={s.receiveTitle}>
              {`Received ${received} / ${o.buckets.length} buckets`}
              {remote.length ? ` · Loaded ${loaded} / ${remote.length}` : ""}
            </Text>
            <Ionicons
              name={open ? "chevron-up" : "chevron-down"}
              size={18}
              color={COLORS.textMuted}
            />
          </Pressable>
          {open
            ? o.buckets.map((b) => (
                <View key={b.bucket} style={s.bucket}>
                  <Ionicons
                    name={
                      b.arrived
                        ? "flag"
                        : b.loaded
                          ? "car"
                          : b.received
                            ? "checkmark-circle"
                            : "ellipse-outline"
                    }
                    size={18}
                    color={b.received ? COLORS.success : COLORS.textMuted}
                  />
                  <Text
                    style={[s.bucketText, b.received && { color: COLORS.text }]}
                  >
                    {[
                      b.bucket,
                      b.varieties.join(", "),
                      `${fmt(b.stems)} stems`,
                      b.greenhouse,
                      b.qc === "Rejected" ? "rejected" : "",
                      b.arrived
                        ? `at ${b.hub}`
                        : b.loaded
                          ? `on the way to ${b.hub}`
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </View>
              ))
            : null}
        </View>
      ) : null}
    </View>
  );
}

function StatusPill({ order }: { order: SeaFreightOrder }) {
  const waiting = order.buckets.some((b) => !b.received);
  const toQc = order.buckets.some((b) => b.received && !b.qc);
  const toLoad = order.buckets.some(
    (b) => b.remote && !b.loaded && b.qc === "Accepted",
  );
  const [label, color] =
    order.buckets.length === 0
      ? ["Harvesting", COLORS.textMuted]
      : waiting
        ? ["To receive", COLORS.warn]
        : toQc
          ? ["To QC", COLORS.warn]
          : toLoad
            ? ["To load", COLORS.warn]
            : ["Received", COLORS.success];
  return (
    <View style={[s.pill, { borderColor: color }]}>
      <Text style={[s.pillText, { color }]}>{label}</Text>
    </View>
  );
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <View style={s.total}>
      <Text style={s.totalValue}>{fmt(value)}</Text>
      <Text style={s.totalLabel}>{label}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  pinned: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  list: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  order: {
    backgroundColor: COLORS.surface,
    borderRadius: borderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.md,
    color: COLORS.text,
  },
  sub: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.sm,
    color: COLORS.textSecondary,
  },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  pillText: { fontFamily: fontFamily.medium, fontSize: fontSize.xs },
  totals: { flexDirection: "row", gap: spacing.sm, marginVertical: spacing.sm },
  total: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: borderRadius.sm,
    paddingVertical: spacing.sm,
    alignItems: "center",
  },
  totalValue: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  totalLabel: {
    fontFamily: fontFamily.regular,
    fontSize: fontSize.xs,
    color: COLORS.textMuted,
  },
  line: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingTop: spacing.sm,
    gap: 4,
  },
  lineHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  lineTitle: {
    flex: 1,
    fontFamily: fontFamily.medium,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  lineQty: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  receive: {
    marginTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  receiveHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  receiveTitle: {
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.sm,
    color: COLORS.text,
  },
  bucket: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  qcActions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm },
  bucketText: {
    flex: 1,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.sm,
    color: COLORS.textMuted,
  },
});
