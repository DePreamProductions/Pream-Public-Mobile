import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FigureCard } from '../components/FigureCard';
import { Button, Chip, EmptyState } from '../components/ui';
import { listFigures, type SortKey } from '../db/repo';
import { STATUS_META, type FigureWithItem, type Status } from '../db/types';
import { colors, radius, spacing } from '../theme';

type FilterKey = 'all' | Status | 'upcoming' | 'unassigned';

const FILTERS: { key: FilterKey; label: string; color?: string }[] = [
  { key: 'all', label: 'Alle' },
  { key: 'owned', label: STATUS_META.owned.label, color: STATUS_META.owned.color },
  { key: 'wanted', label: STATUS_META.wanted.label, color: STATUS_META.wanted.color },
  { key: 'preordered', label: STATUS_META.preordered.label, color: STATUS_META.preordered.color },
  { key: 'upcoming', label: 'Erscheint bald', color: '#F472B6' },
  { key: 'duplicate', label: STATUS_META.duplicate.label, color: STATUS_META.duplicate.color },
  { key: 'not_wanted', label: STATUS_META.not_wanted.label, color: STATUS_META.not_wanted.color },
  { key: 'sold', label: STATUS_META.sold.label, color: STATUS_META.sold.color },
  { key: 'unassigned', label: 'Ohne Status' },
];

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Zuletzt geändert' },
  { key: 'name', label: 'Name' },
  { key: 'series', label: 'Serie' },
  { key: 'release', label: 'Erscheinung' },
];

export default function CollectionScreen() {
  const navigation = useNavigation();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sort, setSort] = useState<SortKey>('recent');
  const [figures, setFigures] = useState<FigureWithItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortOpen, setSortOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listFigures({
        query,
        statuses:
          filter === 'all' || filter === 'upcoming' || filter === 'unassigned'
            ? undefined
            : [filter],
        onlyUpcoming: filter === 'upcoming',
        onlyUnassigned: filter === 'unassigned',
        sort,
      });
      setFigures(rows);
    } finally {
      setLoading(false);
    }
  }, [query, filter, sort]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const headline = useMemo(() => {
    const count = figures.length;
    if (loading) return 'Lade …';
    if (count === 0) return 'Keine Treffer';
    return `${count} ${count === 1 ? 'Figur' : 'Figuren'}`;
  }, [figures.length, loading]);

  const activeSort = SORTS.find((s) => s.key === sort)?.label ?? '';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Sammlung</Text>
        <Text style={styles.count}>{headline}</Text>
      </View>

      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>🔍</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Name, Serie, Hersteller, Barcode"
            placeholderTextColor={colors.textFaint}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Sammlung durchsuchen"
          />
          {query.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Suche leeren"
              onPress={() => setQuery('')}
              hitSlop={8}
            >
              <Text style={styles.clearIcon}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <FlatList
        horizontal
        data={FILTERS}
        keyExtractor={(item) => item.key}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        renderItem={({ item }) => (
          <Chip
            label={item.label}
            color={item.color}
            active={filter === item.key}
            onPress={() => setFilter(item.key)}
          />
        )}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => setSortOpen((v) => !v)}
        style={styles.sortToggle}
      >
        <Text style={styles.sortToggleText}>Sortierung: {activeSort} {sortOpen ? '▲' : '▼'}</Text>
      </Pressable>

      {sortOpen ? (
        <View style={styles.sortRow}>
          {SORTS.map((s) => (
            <Chip
              key={s.key}
              label={s.label}
              active={sort === s.key}
              onPress={() => {
                setSort(s.key);
                setSortOpen(false);
              }}
            />
          ))}
        </View>
      ) : null}

      {loading && figures.length === 0 ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          data={figures}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          keyboardDismissMode="on-drag"
          renderItem={({ item }) => (
            <FigureCard
              figure={item}
              onPress={() => navigation.navigate('FigureDetail', { id: item.id })}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              emoji={query || filter !== 'all' ? '🔎' : '🗃️'}
              title={query || filter !== 'all' ? 'Nichts gefunden' : 'Deine Datenbank ist leer'}
              body={
                query || filter !== 'all'
                  ? 'Andere Suche oder anderer Filter bringt vielleicht mehr.'
                  : 'Scanne den Barcode einer Verpackung oder leg die erste Figur von Hand an.'
              }
              action={
                query || filter !== 'all' ? (
                  <Button
                    label="Filter zurücksetzen"
                    variant="secondary"
                    onPress={() => {
                      setQuery('');
                      setFilter('all');
                    }}
                  />
                ) : (
                  <Button
                    label="Erste Figur anlegen"
                    onPress={() => navigation.navigate('EditFigure', {})}
                  />
                )
              }
            />
          }
        />
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Figur hinzufügen"
        onPress={() => navigation.navigate('EditFigure', {})}
        style={({ pressed }) => [styles.fab, pressed ? { opacity: 0.85 } : null]}
      >
        <Text style={styles.fabText}>＋</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: spacing(4),
    paddingTop: spacing(3),
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  count: { fontSize: 13, fontWeight: '600', color: colors.textDim },

  searchRow: { paddingHorizontal: spacing(4), paddingTop: spacing(3.5) },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2.5),
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing(3.5),
    height: 46,
  },
  searchIcon: { fontSize: 15 },
  searchInput: { flex: 1, color: colors.text, fontSize: 15 },
  clearIcon: { color: colors.textDim, fontSize: 15, fontWeight: '700' },

  filterRow: { paddingHorizontal: spacing(4), paddingVertical: spacing(3), gap: spacing(2) },

  sortToggle: { paddingHorizontal: spacing(4), paddingBottom: spacing(2) },
  sortToggleText: { fontSize: 12, fontWeight: '600', color: colors.textFaint },
  sortRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(2),
    paddingHorizontal: spacing(4),
    paddingBottom: spacing(3),
  },

  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: spacing(4), paddingBottom: spacing(24), gap: spacing(2.5) },

  fab: {
    position: 'absolute',
    right: spacing(5),
    bottom: spacing(6),
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: { fontSize: 30, fontWeight: '700', color: '#04121F', lineHeight: 34 },
});
