import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/src/core/ui/Screen';
import { Card } from '@/src/core/ui/Card';
import { Button } from '@/src/core/ui/Button';
import { Dialog } from '@/src/core/ui/Dialog';
import { ScanField, type ScanFieldHandle } from '@/src/core/scanning/ScanField';
import { useToast } from '@/src/core/ui/Toast';
import { useKarenBucketReturnReceiptStore } from '@/src/tenants/karen/state/karen-bucket-return-receipt-store';
import { COLORS, fontFamily, fontSize, spacing } from '@/src/core/theme';

export function KarenBucketReturnReceiptScreen({ userFarm }: { userFarm: string }) {
  const scanRef = useRef<ScanFieldHandle>(null);
  const { busy, batch, scanned, received, scan, confirm, cancel, reset } = useKarenBucketReturnReceiptStore();
  const { showSuccess, showError } = useToast();
  const [asking, setAsking] = useState(false);

  useEffect(() => () => reset(), [reset]);

  const before = batch?.alreadyReceived.length ?? 0;
  const total = batch?.buckets.length ?? 0;
  const got = before + scanned.length;
  const short = total - got;

  const onScan = async (raw: string) => {
    scanRef.current?.clear();
    scanRef.current?.focus();
    const r = await scan(raw, userFarm);
    if (!r.ok && r.message) showError(r.message);
  };

  const onConfirm = async () => {
    setAsking(false);
    const o = await confirm();
    if (o.kind === 'success') showSuccess(o.message);
    else showError(o.message);
    scanRef.current?.focus();
  };

  return (
    <Screen title="Bucket Return — Receipt">
      <Card title={batch ? batch.name : 'Scan the buckets off the truck'}>
        <ScanField ref={scanRef} onScan={onScan} autoFocus placeholder="Scan bucket QR" editable={!busy} />
        {batch ? (
          <>
            <Text style={s.count}>
              {got} / {total}
            </Text>
            <Text style={s.muted}>{short ? `${short} not scanned` : 'All buckets scanned'}</Text>
          </>
        ) : (
          <Text style={s.muted}>{userFarm}</Text>
        )}
      </Card>

      {batch ? (
        <>
          <Button
            label={busy ? 'Saving…' : `Confirm receipt (${got} of ${total})`}
            onPress={() => (short ? setAsking(true) : onConfirm())}
            loading={busy}
            disabled={!scanned.length}
          />
          <View style={{ height: spacing.sm }} />
          <Button label="Cancel" variant="outline" onPress={cancel} disabled={busy} />
        </>
      ) : null}

      {received.length ? (
        <Card title="Received this session">
          {received.map((r, i) => (
            <View key={`${r.name}-${i}`} style={[s.row, i > 0 && s.rowBorder]}>
              <Ionicons
                name={r.count < r.total ? 'alert-circle' : 'checkmark-circle'}
                size={16}
                color={r.count < r.total ? COLORS.danger : COLORS.success}
              />
              <Text style={s.rName}>{r.name}</Text>
              <Text style={s.rCount}>
                {r.count} / {r.total} buckets
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Dialog
        visible={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        icon={{ name: 'warning-outline', tone: 'danger' }}
        title={`${short} bucket${short === 1 ? '' : 's'} not scanned`}
        subtitle={`Confirm ${got} of ${total} received?`}
        actions={
          <>
            <Button label="Keep scanning" variant="outline" onPress={() => setAsking(false)} style={{ flex: 1 }} />
            <Button label="Confirm" onPress={onConfirm} loading={busy} style={{ flex: 1 }} />
          </>
        }
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  count: { fontFamily: fontFamily.bold, fontSize: 28, color: COLORS.text, marginTop: spacing.sm },
  muted: { fontSize: 12, color: COLORS.textMuted, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  rName: { flex: 1, fontFamily: 'monospace', fontSize: fontSize.sm, color: COLORS.text, fontWeight: '700' },
  rCount: { fontFamily: fontFamily.medium, fontSize: fontSize.xs, color: COLORS.textSecondary },
});
