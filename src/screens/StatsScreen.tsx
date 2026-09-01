import { useCallback, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FigureCard } from '../components/FigureCard';
import { Card, EmptyState, SectionTitle } from '../components/ui';
import { getStats, listFigures, type Stats } from '../db/repo';
import { STATUS_META, type FigureWithItem } from '../db/types';
import { formatMoney } from '../lib/format';
import { colors, radius, spacing } from '../theme';

export default function StatsScreen() {
  const navigation = useNavigation();
  const [stats, setStats] = useState<Stats | null>(null);
  const [upcoming, setUpcoming] = useState<FigureWithItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [s, rows] = await Promise.all([
      getStats(),
      listFigures({ onlyUpcoming: true, sort: 'release', limit: 10 }),
    ]);
    setStats(s);
    setUpcoming(rows);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (loading || !stats) {
    return (
      <SafeAreaView style={styles.centered} edges={['top']}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  if (stats.figures === 0) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <Text style={styles.title}>Überblick</Text>
        <EmptyState
          emoji="📊"
          title="Noch nichts auszuwerten"
          body="Sobald die ersten Figuren erfasst sind, siehst du hier Bestand, Wunschliste und was demnächst erscheint."
        />
      </SafeAreaView>
    );
  }

  const maxSeries = Math.max(1, ...stats.series.map((s) => s.count));

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Überblick</Text>

        <View style={styles.tileGrid}>
          <Tile
            value={String(stats.ownedPieces)}
            label={stats.ownedPieces === 1 ? 'Figur im Regal' : 'Figuren im Regal'}
            color={STATUS_META.owned.color}
            wide
          />
          <Tile value={String(stats.wanted)} label="auf der Wunschliste" color={STATUS_META.wanted.color} />
          <Tile value={String(stats.preordered)} label="vorbestellt" color={STATUS_META.preordered.color} />
          <Tile value={String(stats.upcoming)} label="erscheinen noch" color="#F472B6" />
          <Tile value={String(stats.notWanted)} label="aussortiert" color={STATUS_META.not_wanted.color} />
        </View>

        <Card>
          <SectionTitle>Katalog</SectionTitle>
          <StatRow label="Einträge insgesamt" value={String(stats.figures)} />
          <StatRow label="davon in der Sammlung" value={String(stats.owned)} />
          <StatRow label="ohne Status" value={String(stats.unassigned)} />
          <StatRow
            label="Erfasste Kaufsumme"
            value={stats.investment > 0 ? formatMoney(stats.investment) : '– kein Preis erfasst'}
          />
        </Card>

        {stats.series.length > 0 ? (
          <Card>
            <SectionTitle>Sammlung nach Serie</SectionTitle>
            <View style={styles.seriesList}>
              {stats.series.map((s) => (
                <View key={s.series} style={styles.seriesRow}>
                  <Text style={styles.seriesName} numberOfLines={1}>
                    {s.series}
                  </Text>
                  <View style={styles.seriesBarTrack}>
                    <View
                      style={[
                        styles.seriesBarFill,
                        { width: `${Math.round((s.count / maxSeries) * 100)}%` },
                      ]}
                    />
                  </View>
                  <Text style={styles.seriesCount}>{s.count}</Text>
                </View>
              ))}
            </View>
          </Card>
        ) : null}

        {upcoming.length > 0 ? (
          <View style={styles.upcomingBlock}>
            <SectionTitle>Erscheint demnächst</SectionTitle>
            <View style={styles.upcomingList}>
              {upcoming.map((figure) => (
                <FigureCard
                  key={figure.id}
                  figure={figure}
                  onPress={() => navigation.navigate('FigureDetail', { id: figure.id })}
                />
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({
  value,
  label,
  color,
  wide,
}: {
  value: string;
  label: string;
  color: string;
  wide?: boolean;
}) {
  return (
    <View style={[styles.tile, wide ? styles.tileWide : null, { borderColor: `${color}55` }]}>
      <Text style={[styles.tileValue, { color }]}>{value}</Text>
      <Text style={styles.tileLabel}>{label}</Text>
    </View>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  centered: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing(4), gap: spacing(4), paddingBottom: spacing(10) },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    paddingHorizontal: spacing(4),
    paddingTop: spacing(3),
  },

  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2.5) },
  tile: {
    flexGrow: 1,
    flexBasis: '46%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing(4),
    gap: spacing(1),
  },
  tileWide: { flexBasis: '100%' },
  tileValue: { fontSize: 32, fontWeight: '800' },
  tileLabel: { fontSize: 13, color: colors.textDim, fontWeight: '600' },

  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing(2.5),
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: spacing(4),
  },
  statLabel: { fontSize: 14, color: colors.textDim, flex: 1 },
  statValue: { fontSize: 14, color: colors.text, fontWeight: '700' },

  seriesList: { gap: spacing(2.5) },
  seriesRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3) },
  seriesName: { fontSize: 13, color: colors.text, width: 108 },
  seriesBarTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  seriesBarFill: { height: 8, borderRadius: 4, backgroundColor: colors.accent },
  seriesCount: { fontSize: 13, fontWeight: '700', color: colors.textDim, width: 26, textAlign: 'right' },

  upcomingBlock: { gap: spacing(1) },
  upcomingList: { gap: spacing(2.5) },
});
