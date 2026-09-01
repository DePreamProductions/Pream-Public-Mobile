import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StatusBadge } from '../components/FigureCard';
import { Button, Card, SectionTitle } from '../components/ui';
import {
  addSignature,
  findByBarcode,
  getFigure,
  listSignatures,
  recordScan,
  setStatus,
} from '../db/repo';
import {
  STATUS_META,
  daysUntil,
  isUpcoming,
  type FigureWithItem,
  type Status,
} from '../db/types';
import { confidenceLabel, rankCandidates, type ImageSignature } from '../lib/imagehash';
import { formatDate, formatRelativeDays } from '../lib/format';
import { persistPhoto } from '../lib/photos';
import { trySignatureFromUri } from '../lib/signature';
import type { ScreenProps } from '../navigation';
import { colors, radius, spacing } from '../theme';

interface Match {
  figure: FigureWithItem;
  score: number;
}

export default function ScanResultScreen({ route, navigation }: ScreenProps<'ScanResult'>) {
  const input = route.params;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [direct, setDirect] = useState<FigureWithItem | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [probe, setProbe] = useState<ImageSignature | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (input.mode === 'barcode') {
        const figure = await findByBarcode(input.value);
        setDirect(figure);
        setMatches([]);
        await recordScan('barcode', input.value, figure?.id ?? null);
        Haptics.notificationAsync(
          figure
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Warning
        ).catch(() => {});
      } else {
        const signature = await trySignatureFromUri(input.uri);
        setProbe(signature);
        if (!signature) {
          setError(
            'Das Foto ließ sich nicht auswerten. Du kannst die Figur trotzdem manuell suchen oder anlegen.'
          );
          setDirect(null);
          setMatches([]);
        } else {
          const refs = await listSignatures();
          const ranked = rankCandidates(signature, refs, 5, 0.55);
          const resolved: Match[] = [];
          for (const candidate of ranked) {
            const figure = await getFigure(candidate.figureId);
            if (figure) resolved.push({ figure, score: candidate.score });
          }
          setMatches(resolved);
          setDirect(null);
          await recordScan('photo', null, resolved[0]?.figure.id ?? null);
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unbekannter Fehler beim Auswerten.');
    } finally {
      setLoading(false);
    }
  }, [input]);

  useEffect(() => {
    run();
  }, [run]);

  const applyStatus = useCallback(
    async (figureId: number, status: Status) => {
      await setStatus(figureId, status);
      const refreshed = await getFigure(figureId);
      if (refreshed) {
        setDirect((prev) => (prev?.id === figureId ? refreshed : prev));
        setMatches((prev) =>
          prev.map((m) => (m.figure.id === figureId ? { ...m, figure: refreshed } : m))
        );
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    },
    []
  );

  /** Bestätigt der Nutzer einen Treffer, wird das Foto zur Referenz – so wird
   *  die Erkennung mit jeder Benutzung besser. */
  const confirmMatch = useCallback(
    async (figureId: number) => {
      if (input.mode !== 'photo' || !probe) {
        navigation.replace('FigureDetail', { id: figureId });
        return;
      }
      try {
        const stored = await persistPhoto(input.uri);
        await addSignature(figureId, probe.dhash, probe.hist, stored);
      } catch (e) {
        console.warn('[scan] Referenzfoto konnte nicht gespeichert werden:', e);
      }
      navigation.replace('FigureDetail', { id: figureId });
    },
    [input, navigation, probe]
  );

  const createNew = useCallback(() => {
    navigation.replace('EditFigure', {
      barcode: input.mode === 'barcode' ? input.value : undefined,
      photoUri: input.mode === 'photo' ? input.uri : undefined,
    });
  }, [input, navigation]);

  if (loading) {
    return (
      <SafeAreaView style={styles.centered} edges={['bottom']}>
        <ActivityIndicator color={colors.accent} size="large" />
        <Text style={styles.loadingText}>
          {input.mode === 'barcode' ? 'Barcode wird nachgeschlagen …' : 'Bild wird ausgewertet …'}
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {input.mode === 'photo' ? (
          <Image source={{ uri: input.uri }} style={styles.preview} contentFit="cover" />
        ) : (
          <View style={styles.barcodeChip}>
            <Text style={styles.barcodeChipLabel}>Gescannter Code</Text>
            <Text style={styles.barcodeChipValue}>{input.value}</Text>
          </View>
        )}

        {error ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </Card>
        ) : null}

        {direct ? (
          <VerdictCard figure={direct} onStatus={applyStatus} onOpen={() => confirmMatch(direct.id)} />
        ) : null}

        {matches.length > 0 ? (
          <View style={styles.matchList}>
            <SectionTitle>
              {matches.length === 1 ? 'Ein möglicher Treffer' : `${matches.length} mögliche Treffer`}
            </SectionTitle>
            {matches.map((match) => (
              <MatchRow
                key={match.figure.id}
                match={match}
                onPress={() => confirmMatch(match.figure.id)}
              />
            ))}
            <Text style={styles.matchHint}>
              Tippe den richtigen Treffer an – das Foto wird dann als Referenz
              gespeichert und die Erkennung wird beim nächsten Mal besser.
            </Text>
          </View>
        ) : null}

        {!direct && matches.length === 0 && !error ? (
          <Card style={styles.unknownCard}>
            <Text style={styles.unknownEmoji}>🆕</Text>
            <Text style={styles.unknownTitle}>Noch nicht in deiner Datenbank</Text>
            <Text style={styles.unknownBody}>
              {input.mode === 'barcode'
                ? 'Zu diesem Barcode gibt es noch keinen Eintrag. Leg die Figur an – der Code wird direkt übernommen und beim nächsten Scan sofort erkannt.'
                : 'Kein ausreichend ähnliches Referenzfoto gefunden. Leg die Figur an oder such sie in deiner Sammlung und ergänze dort ein Referenzfoto.'}
            </Text>
          </Card>
        ) : null}

        <View style={styles.actions}>
          <Button label="Neue Figur anlegen" icon="＋" onPress={createNew} />
          <Button
            label={input.mode === 'photo' ? 'Neues Foto' : 'Weiter scannen'}
            variant="secondary"
            onPress={() => navigation.goBack()}
          />
          <Button
            label="In der Sammlung suchen"
            variant="ghost"
            onPress={() => navigation.navigate('Tabs', { screen: 'Sammlung' })}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function VerdictCard({
  figure,
  onStatus,
  onOpen,
}: {
  figure: FigureWithItem;
  onStatus: (id: number, status: Status) => void;
  onOpen: () => void;
}) {
  const upcoming = isUpcoming(figure.release_date);
  const meta = figure.status ? STATUS_META[figure.status] : null;
  const accent = meta?.color ?? colors.textFaint;

  const headline = meta
    ? meta.verdict
    : upcoming
      ? 'Kennst du – aber noch nicht eingeordnet'
      : 'Im Katalog, aber ohne Status';

  const emoji = !meta
    ? '❔'
    : figure.status === 'owned'
      ? '✅'
      : figure.status === 'duplicate'
        ? '⚠️'
        : figure.status === 'wanted'
          ? '⭐'
          : figure.status === 'preordered'
            ? '📦'
            : figure.status === 'not_wanted'
              ? '🚫'
              : '📤';

  return (
    <Card style={[styles.verdict, { borderColor: accent }]}>
      <View style={[styles.verdictHeader, { backgroundColor: `${accent}1A` }]}>
        <Text style={styles.verdictEmoji}>{emoji}</Text>
        <Text style={[styles.verdictHeadline, { color: accent }]}>{headline}</Text>
      </View>

      <Pressable accessibilityRole="button" onPress={onOpen} style={styles.verdictBody}>
        <Text style={styles.verdictName}>{figure.name}</Text>
        {[figure.series, figure.manufacturer].filter(Boolean).length > 0 ? (
          <Text style={styles.verdictSub}>
            {[figure.series, figure.manufacturer].filter(Boolean).join(' · ')}
          </Text>
        ) : null}

        <View style={styles.verdictMeta}>
          <StatusBadge status={figure.status} />
          {(figure.quantity ?? 1) > 1 ? (
            <Text style={styles.verdictQuantity}>{figure.quantity}× vorhanden</Text>
          ) : null}
        </View>

        {upcoming && figure.release_date ? (
          <View style={styles.releaseBanner}>
            <Text style={styles.releaseText}>
              ⏳ Erscheint {formatRelativeDays(daysUntil(figure.release_date))} ·{' '}
              {formatDate(figure.release_date)}
            </Text>
          </View>
        ) : null}
      </Pressable>

      <View style={styles.quickActions}>
        <SectionTitle style={{ marginBottom: spacing(2) }}>Status setzen</SectionTitle>
        <View style={styles.quickGrid}>
          {(['owned', 'wanted', 'preordered', 'not_wanted'] as Status[]).map((status) => {
            const active = figure.status === status;
            const statusMeta = STATUS_META[status];
            return (
              <Pressable
                key={status}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => onStatus(figure.id, status)}
                style={({ pressed }) => [
                  styles.quickButton,
                  {
                    borderColor: active ? statusMeta.color : colors.border,
                    backgroundColor: active ? `${statusMeta.color}22` : colors.surfaceAlt,
                  },
                  pressed ? { opacity: 0.75 } : null,
                ]}
              >
                <Text
                  style={[
                    styles.quickButtonText,
                    { color: active ? statusMeta.color : colors.textDim },
                  ]}
                >
                  {statusMeta.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Card>
  );
}

function MatchRow({ match, onPress }: { match: Match; onPress: () => void }) {
  const percent = Math.round(match.score * 100);
  return (
    <Card style={styles.matchRow} onPress={onPress}>
      {match.figure.image_uri ? (
        <Image source={{ uri: match.figure.image_uri }} style={styles.matchThumb} contentFit="cover" />
      ) : (
        <View style={[styles.matchThumb, styles.matchThumbEmpty]}>
          <Text style={styles.matchThumbLetter}>
            {match.figure.name.trim().charAt(0).toUpperCase() || '?'}
          </Text>
        </View>
      )}
      <View style={styles.matchBody}>
        <Text style={styles.matchName} numberOfLines={2}>
          {match.figure.name}
        </Text>
        <View style={styles.matchMeta}>
          <StatusBadge status={match.figure.status} small />
          <Text style={styles.matchScore}>
            {confidenceLabel(match.score)} · {percent}%
          </Text>
        </View>
        <View style={styles.scoreTrack}>
          <View style={[styles.scoreFill, { width: `${percent}%` }]} />
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  centered: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(4),
  },
  loadingText: { color: colors.textDim, fontSize: 14, fontWeight: '600' },
  content: { padding: spacing(4), gap: spacing(4), paddingBottom: spacing(10) },

  preview: {
    width: '100%',
    height: 210,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  barcodeChip: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing(3.5),
  },
  barcodeChipLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textFaint,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  barcodeChipValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    marginTop: spacing(1),
    letterSpacing: 1,
  },

  errorCard: { borderColor: colors.danger },
  errorText: { color: colors.danger, fontSize: 14, lineHeight: 20 },

  verdict: { padding: 0, overflow: 'hidden', borderWidth: 2 },
  verdictHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(3),
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(4),
  },
  verdictEmoji: { fontSize: 28 },
  verdictHeadline: { fontSize: 19, fontWeight: '800', flex: 1 },
  verdictBody: { paddingHorizontal: spacing(4), paddingTop: spacing(4), gap: spacing(1.5) },
  verdictName: { fontSize: 20, fontWeight: '800', color: colors.text, lineHeight: 26 },
  verdictSub: { fontSize: 14, color: colors.textDim },
  verdictMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), marginTop: spacing(2) },
  verdictQuantity: { fontSize: 13, fontWeight: '600', color: colors.textDim },
  releaseBanner: {
    marginTop: spacing(3),
    backgroundColor: '#F472B61A',
    borderRadius: radius.md,
    padding: spacing(3),
  },
  releaseText: { color: '#F472B6', fontSize: 13, fontWeight: '700' },

  quickActions: { padding: spacing(4) },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  quickButton: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing(3.5),
    paddingVertical: spacing(2.5),
  },
  quickButtonText: { fontSize: 13, fontWeight: '700' },

  matchList: { gap: spacing(2.5) },
  matchRow: { flexDirection: 'row', gap: spacing(3.5), padding: spacing(3), alignItems: 'center' },
  matchThumb: { width: 58, height: 58, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  matchThumbEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  matchThumbLetter: { fontSize: 22, fontWeight: '800', color: colors.textFaint },
  matchBody: { flex: 1, gap: spacing(1.5) },
  matchName: { fontSize: 15, fontWeight: '700', color: colors.text },
  matchMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing(2) },
  matchScore: { fontSize: 12, fontWeight: '600', color: colors.textDim },
  scoreTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    marginTop: spacing(0.5),
  },
  scoreFill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
  matchHint: {
    fontSize: 12,
    color: colors.textFaint,
    lineHeight: 18,
    marginTop: spacing(1),
  },

  unknownCard: { alignItems: 'center' },
  unknownEmoji: { fontSize: 40, marginBottom: spacing(2) },
  unknownTitle: { fontSize: 18, fontWeight: '800', color: colors.text, textAlign: 'center' },
  unknownBody: {
    fontSize: 14,
    color: colors.textDim,
    textAlign: 'center',
    lineHeight: 20,
    marginTop: spacing(2),
  },

  actions: { gap: spacing(2.5), marginTop: spacing(2) },
});
