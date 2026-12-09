import { ScanField, type ScanFieldHandle } from '@/src/core/scanning/ScanField';
import { COLORS, fontFamily, scaleFont } from '@/src/core/theme';
import { Button } from '@/src/core/ui/Button';
import { Card } from '@/src/core/ui/Card';
import { SearchSelect } from '@/src/core/ui/SearchSelect';
import { Segmented } from '@/src/core/ui/Segmented';
import { Screen } from '@/src/core/ui/Screen';
import { Skeleton } from '@/src/core/ui/Skeleton';
import { useToast } from '@/src/core/ui/Toast';
import { useKarenColdroomQcStore } from '@/src/tenants/karen/state/karen-coldroom-qc-store';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

export function KarenColdroomQcScreen() {
  const loading = useKarenColdroomQcStore((s) => s.loading);
  const loadError = useKarenColdroomQcStore((s) => s.loadError);
  const parameters = useKarenColdroomQcStore((s) => s.parameters);
  const loadInitialData = useKarenColdroomQcStore((s) => s.loadInitialData);

  const scanning = useKarenColdroomQcStore((s) => s.scanning);
  const scanningId = useKarenColdroomQcStore((s) => s.scanningId);
  const scanError = useKarenColdroomQcStore((s) => s.scanError);
  const bucket = useKarenColdroomQcStore((s) => s.bucket);
  const scanBucket = useKarenColdroomQcStore((s) => s.scanBucket);

  const rejects = useKarenColdroomQcStore((s) => s.rejects);
  const mode = useKarenColdroomQcStore((s) => s.mode);
  const setMode = useKarenColdroomQcStore((s) => s.setMode);
  const addReject = useKarenColdroomQcStore((s) => s.addReject);
  const removeReject = useKarenColdroomQcStore((s) => s.removeReject);
  const setRejectStems = useKarenColdroomQcStore((s) => s.setRejectStems);

  const submitting = useKarenColdroomQcStore((s) => s.submitting);
  const canSubmit = useKarenColdroomQcStore((s) => s.canSubmit);
  const submit = useKarenColdroomQcStore((s) => s.submit);

  const { showSuccess, showError } = useToast();
  const scanRef = useRef<ScanFieldHandle>(null);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const onScan = async (raw: string) => {
    const r = await scanBucket(raw);
    if (!r.ok && r.message) showError(r.message);
  };

  const onSubmit = async () => {
    const outcome = await submit();
    if (outcome.kind === 'ok') {
      showSuccess(outcome.message);
      scanRef.current?.focus?.();
    } else {
      showError(outcome.message);
    }
  };

  const wholeBucket = mode === 'bucket';
  const available = bucket?.availableStems ?? 0;
  const total = wholeBucket
    ? (rejects.length ? available : 0)
    : rejects.reduce((sum, r) => sum + (Number(r.stems) || 0), 0);
  const overLimit = !!bucket && total > available;
  const usedReasons = new Set(rejects.map((r) => r.reason));
  const reasonOptions = parameters.filter((p) => !usedReasons.has(p.name)).map((p) => p.name);

  return (
    <Screen
      title="Coldroom QC"
      loading={loading && parameters.length === 0}
      error={loadError ?? undefined}
      onRetry={loadInitialData}
      scroll={false}
    >
      <ScrollView showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadInitialData} />}
      >
        {/* SCAN */}
        <Card>
          <Text style={s.section}>SCAN BUCKET</Text>
          <Text style={s.hint}>Scan a bucket in the coldroom to reject stems with issues.</Text>
          <View style={{ height: 12 }} />
          <ScanField
            ref={scanRef}
            onScan={onScan}
            placeholder="Scan bucket QR"
            editable={!scanning}
          />
          {scanError ? <Text style={s.errorText}>{scanError}</Text> : null}
        </Card>

        {scanning && !bucket ? (
          <Card>
            <View style={s.headPair}>
              <View style={s.shrink}>
                <Text style={s.bucketId} numberOfLines={1}>
                  {scanningId ?? ''}
                </Text>
                <Text style={s.headLabel}>Bucket</Text>
              </View>
              <View style={s.headRight}>
                <Skeleton width={78} height={20} radius={6} />
                <Text style={s.headLabel}>Shelf</Text>
              </View>
            </View>
            <View style={{ height: 10 }} />
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} style={[s.rowBetween, { paddingVertical: 5 }]}>
                <Skeleton width="35%" height={12} />
                <Skeleton width="30%" height={12} />
              </View>
            ))}
          </Card>
        ) : null}

        {bucket ? (
          <>
            {/* BUCKET DETAILS */}
            <Card>
              <View style={s.headPair}>
                <View style={s.shrink}>
                  <Text style={s.bucketId} numberOfLines={1}>
                    {bucket.bucketId}
                  </Text>
                  <Text style={s.headLabel}>Bucket</Text>
                </View>
                {bucket.isShelved ? (
                  <View style={s.headRight}>
                    <Text style={s.shelvedBadge} numberOfLines={1}>
                      {bucket.shelf || 'Shelved'}
                    </Text>
                    <Text style={s.headLabel}>Shelf</Text>
                  </View>
                ) : (
                  <View style={[s.headRight, s.shrink]}>
                    <Text style={s.coldBadge} numberOfLines={1}>
                      {bucket.sourceWarehouse.replace(/ - [A-Z]+$/, '') || 'Not shelved'}
                    </Text>
                    <Text style={s.headLabel}>Cold store</Text>
                  </View>
                )}
              </View>
              <View style={{ height: 10 }} />
              <DetailRow label="Farm" value={bucket.farm} />
              <DetailRow label="Greenhouse" value={bucket.greenhouse} />
              <DetailRow label="Variety" value={bucket.variety} />
              <DetailRow label="Stems received" value={String(bucket.stemsReceived)} />
              <DetailRow label="Available stems" value={String(bucket.availableStems)} strong />
            </Card>

            {/* REJECTIONS */}
            <Card>
              <Segmented
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'bucket', label: 'Whole bucket' },
                  { value: 'stems', label: 'Stems' },
                ]}
              />
              <View style={{ height: 12 }} />
              <SearchSelect
                label="Reason"
                iconName="alert-circle-outline"
                value={wholeBucket ? (rejects[0]?.reason ?? null) : null}
                options={reasonOptions}
                placeholder="Search reason"
                onChange={addReject}
              />

              {rejects.length > 0 ? (
                <>
                  <View style={{ height: 12 }} />
                  <View style={s.headerRow}>
                    <Text style={[s.headerText, { flex: 1 }]}>REASON</Text>
                    <Text style={[s.headerText, s.stemsCol]}>STEMS</Text>
                    <View style={s.removeCol} />
                  </View>
                  {rejects.map((r) => (
                    <View key={r.id} style={s.rejectRow}>
                      <Text style={s.reasonText} numberOfLines={2}>
                        {r.reasonLabel}
                      </Text>
                      {wholeBucket ? (
                        <Text style={[s.totalValue, s.stemsCol]}>{available}</Text>
                      ) : (
                        <TextInput
                          value={r.stems}
                          onChangeText={(v) => setRejectStems(r.id, v)}
                          placeholder="0"
                          placeholderTextColor={COLORS.textMuted}
                          keyboardType="number-pad"
                          style={[s.stemsInput, s.stemsCol]}
                        />
                      )}
                      <Pressable onPress={() => removeReject(r.id)} hitSlop={8} style={s.removeCol}>
                        <MaterialCommunityIcons name="close-circle" size={22} color={COLORS.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                  <View style={s.totalRow}>
                    <Text style={s.totalLabel}>Total rejected</Text>
                    <Text style={[s.totalValue, overLimit && { color: COLORS.danger }]}>
                      {total} / {available}
                    </Text>
                  </View>
                  {overLimit ? (
                    <Text style={s.errorText}>
                      Cannot reject more than the {available} available stems.
                    </Text>
                  ) : null}
                </>
              ) : null}
            </Card>

            <Button
              label={submitting ? 'Saving…' : wholeBucket ? 'REJECT WHOLE BUCKET' : 'SAVE COLDROOM REJECT'}
              onPress={onSubmit}
              loading={submitting}
              disabled={!canSubmit()}
              style={{ height: 56 }}
            />
          </>
        ) : null}
      </ScrollView>

    </Screen>
  );
}

function DetailRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.detailRow}>
      <Text style={s.detailLabel}>{label}</Text>
      <Text style={[s.detailValue, strong && s.detailValueStrong]}>{value || '—'}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  section: { fontFamily: fontFamily.bold, color: COLORS.textMuted, fontSize: scaleFont(12), letterSpacing: 0.4 },
  hint: { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, marginTop: 4 },
  errorText: { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: 'red', marginTop: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  shrink: { flexShrink: 1 },
  bucketId: { fontFamily: fontFamily.bold, color: COLORS.text, fontSize: scaleFont(20) },
  headPair: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  headRight: { alignItems: 'flex-end' },
  headLabel: { fontFamily: fontFamily.medium, color: COLORS.textMuted, fontSize: scaleFont(12), marginTop: 2 },
  shelvedBadge: { fontFamily: fontFamily.bold, fontSize: scaleFont(20), color: COLORS.primary },
  coldBadge: { fontFamily: fontFamily.bold, fontSize: scaleFont(14), color: COLORS.textMuted, flexShrink: 1, textAlign: 'right' },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  detailLabel: { fontFamily: fontFamily.regular, fontSize: scaleFont(13), color: COLORS.textMuted },
  detailValue: { flexShrink: 1, textAlign: 'right', fontFamily: fontFamily.medium, fontSize: scaleFont(13), color: COLORS.text },
  detailValueStrong: { fontFamily: fontFamily.bold, fontSize: scaleFont(15) },
  headerRow: { flexDirection: 'row', alignItems: 'center', paddingBottom: 6 },
  headerText: { fontFamily: fontFamily.bold, fontSize: scaleFont(11), color: COLORS.textMuted, letterSpacing: 0.3 },
  stemsCol: { width: 70, textAlign: 'center' },
  removeCol: { width: 34, alignItems: 'center' },
  rejectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
  reasonText: { fontFamily: fontFamily.regular, flex: 1, fontSize: scaleFont(14), color: COLORS.text },
  stemsInput: {
    fontFamily: fontFamily.regular,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: scaleFont(14),
    color: COLORS.text,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  totalLabel: { flexShrink: 1, fontFamily: fontFamily.semiBold, fontSize: scaleFont(13), color: COLORS.text },
  totalValue: { fontFamily: fontFamily.bold, fontSize: scaleFont(15), color: COLORS.text },
});
