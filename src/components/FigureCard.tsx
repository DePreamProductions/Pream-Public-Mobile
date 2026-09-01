import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { STATUS_META, daysUntil, isUpcoming, type FigureWithItem, type Status } from '../db/types';
import { colors, radius, spacing } from '../theme';
import { formatRelativeDays } from '../lib/format';
import { ColorSwatches } from './PhotoCheck';
import { Card } from './ui';

export function StatusBadge({ status, small }: { status: Status | null; small?: boolean }) {
  const meta = status ? STATUS_META[status] : null;
  const color = meta?.color ?? colors.textFaint;
  const label = meta?.short ?? 'Nicht erfasst';
  return (
    <View
      style={[
        styles.badge,
        { borderColor: color, backgroundColor: `${color}1F` },
        small ? styles.badgeSmall : null,
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.badgeText, { color }, small ? { fontSize: 11 } : null]}>{label}</Text>
    </View>
  );
}

export function UpcomingBadge({ releaseDate }: { releaseDate: string }) {
  const days = daysUntil(releaseDate);
  return (
    <View style={[styles.badge, { borderColor: '#F472B6', backgroundColor: '#F472B61F' }]}>
      <Text style={[styles.badgeText, { color: '#F472B6' }]}>
        Erscheint {formatRelativeDays(days)}
      </Text>
    </View>
  );
}

export function FigureCard({
  figure,
  onPress,
}: {
  figure: FigureWithItem;
  onPress: () => void;
}) {
  const upcoming = isUpcoming(figure.release_date);
  const subtitle = [figure.line, figure.series, figure.manufacturer]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card style={styles.card} onPress={onPress}>
      <View style={styles.thumbWrap}>
        {figure.image_uri ? (
          <Image
            source={{ uri: figure.image_uri }}
            style={styles.thumb}
            contentFit="cover"
            transition={120}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbPlaceholder]}>
            <Text style={styles.thumbPlaceholderText}>
              {figure.name.trim().charAt(0).toUpperCase() || '?'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.body}>
        <Text style={styles.name} numberOfLines={2}>
          {figure.name}
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
        <View style={styles.badges}>
          <StatusBadge status={figure.status} small />
          <ColorSwatches raw={figure.colors} compact />
          {figure.status && (figure.quantity ?? 1) > 1 ? (
            <Text style={styles.quantity}>×{figure.quantity}</Text>
          ) : null}
          {upcoming && figure.release_date ? (
            <Text style={styles.upcoming}>
              ⏳ {formatRelativeDays(daysUntil(figure.release_date))}
            </Text>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing(3),
    gap: spacing(3.5),
  },
  thumbWrap: { width: 62, height: 62 },
  thumb: { width: 62, height: 62, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  thumbPlaceholderText: { fontSize: 24, fontWeight: '800', color: colors.textFaint },
  body: { flex: 1, gap: spacing(1) },
  name: { fontSize: 15, fontWeight: '700', color: colors.text, lineHeight: 20 },
  subtitle: { fontSize: 13, color: colors.textDim },
  badges: { flexDirection: 'row', alignItems: 'center', gap: spacing(2), marginTop: spacing(1) },
  quantity: { fontSize: 12, fontWeight: '700', color: colors.textDim },
  upcoming: { fontSize: 12, fontWeight: '600', color: '#F472B6' },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(1.5),
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing(2.5),
    paddingVertical: spacing(1),
    alignSelf: 'flex-start',
  },
  badgeSmall: { paddingHorizontal: spacing(2), paddingVertical: 2 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
