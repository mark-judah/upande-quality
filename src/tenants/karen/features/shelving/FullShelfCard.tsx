import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card } from '@/src/core/ui/Card';
import { Button } from '@/src/core/ui/Button';
import { Dialog } from '@/src/core/ui/Dialog';
import { useToast } from '@/src/core/ui/Toast';
import { useAuthStore } from '@/src/core/auth/store';
import {
  contentLine,
  groupShelfRows,
  type ShelfBucketGroup,
} from '@/src/core/features/traceability/shelf-groups';
import { karenTraceabilityApi } from '@/src/tenants/karen/api/karen-traceability-api';
import type { RawShelfItemOnShelf } from '@/src/tenants/karen/api/karen-shelving-api';
import { COLORS, fontFamily, scaleFont } from '@/src/core/theme';

const SHELF_CLEARER_ROLE = 'Shelf Clearer';

type Row = { shelfItem: string; bucketId: string; variety: string; stemLength: string; stems: number; shelvedOn: string };

/** A full shelf's buckets on the system, each one clearable (with a confirmation) when it is not physically there. */
export function FullShelfCard({
  shelfId,
  items,
  onCleared,
}: {
  shelfId: string;
  items: RawShelfItemOnShelf[];
  onCleared: () => void;
}) {
  const canClear = useAuthStore((s) => s.hasRole(SHELF_CLEARER_ROLE));
  const { showSuccess, showError } = useToast();
  const [cleared, setCleared] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<ShelfBucketGroup<Row> | null>(null);
  const [clearing, setClearing] = useState(false);

  const buckets = useMemo(
    () =>
      groupShelfRows<Row>(
        items
          .map((i) => ({
            shelfItem: i.shelf_item,
            bucketId: i.bucket_id,
            variety: i.variety,
            stemLength: i.stem_length,
            stems: i.stems,
            shelvedOn: i.shelved_on,
          }))
          .filter((r) => !cleared.has(r.bucketId.toUpperCase())),
        (r) => r.stems,
      ),
    [items, cleared],
  );

  // Clear takes the whole bucket off: every one of its rows.
  const clear = async () => {
    if (!confirm) return;
    setClearing(true);
    try {
      for (const row of confirm.rows) {
        const out = await karenTraceabilityApi.clearShelfItem(row.shelfItem);
        if (out.status !== 'success') {
          showError(out.message || 'Could not clear the bucket.');
          return;
        }
      }
      showSuccess(`${confirm.bucketId} cleared from ${shelfId}.`);
      setCleared((prev) => new Set(prev).add(confirm.bucketId));
      setConfirm(null);
      onCleared();
    } catch (e) {
      showError((e as Error)?.message || 'Could not clear the bucket.');
    } finally {
      setClearing(false);
    }
  };

  if (!buckets.length) return null;
  return (
    <>
      <Card title={`On ${shelfId}`}>
        {buckets.map((b, i) => (
          <View key={b.bucketId} style={[s.bucket, i > 0 && s.divider]}>
            <View style={{ flex: 1 }}>
              <Text style={s.bucketId}>{b.bucketId}</Text>
              {b.contents.map((c) => (
                <Text key={`${c.variety}-${c.stemLength}`} style={s.line}>
                  {contentLine(c)}
                </Text>
              ))}
              {b.rows[0]?.shelvedOn ? <Text style={s.muted}>Shelved {b.rows[0].shelvedOn.slice(0, 16)}</Text> : null}
            </View>
            {canClear ? (
              <Button label="Clear" size="sm" onPress={() => setConfirm(b)} style={s.clearBtn} />
            ) : null}
          </View>
        ))}
      </Card>

      <Dialog
        visible={!!confirm}
        onClose={() => setConfirm(null)}
        busy={clearing}
        icon={{ name: 'trash-outline', tone: 'danger' }}
        title={`Clear ${confirm?.bucketId ?? ''} from ${shelfId}?`}
        subtitle={confirm ? confirm.contents.map(contentLine).join('\n') : undefined}
        actions={
          <>
            <Button label="No" variant="outline" onPress={() => setConfirm(null)} disabled={clearing} style={{ flex: 1 }} />
            <Button
              label={clearing ? 'Clearing…' : 'Yes, clear'}
              onPress={clear}
              loading={clearing}
              style={{ ...s.clearBtn, flex: 1 }}
            />
          </>
        }
      />
    </>
  );
}

const s = StyleSheet.create({
  bucket: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  bucketId: { fontFamily: fontFamily.bold, fontSize: scaleFont(15), color: COLORS.text },
  line: { fontFamily: fontFamily.regular, fontSize: scaleFont(13), color: COLORS.text, marginTop: 2 },
  muted: { fontFamily: fontFamily.regular, fontSize: scaleFont(12), color: COLORS.textMuted, marginTop: 2 },
  clearBtn: { backgroundColor: COLORS.danger },
});
