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
import { ColorSwatches, PhotoCheckCard } from '../components/PhotoCheck';
import { Button, Card, SectionTitle } from '../components/ui';
import {
  addSignature,
  findByBarcode,
  getFigure,
  getPhotoCounts,
  listSignatures,
  listSignaturesFor,
  recordScan,
  setFigureColors,
  setStatus,
  type PhotoCounts,
} from '../db/repo';
import {
  STATUS_META,
  daysUntil,
  isUpcoming,
  type FigureWithItem,
  type PhotoKind,
  type Signature,
  type Status,
} from '../db/types';
import { serializeColors } from '../lib/colors';
import { barcodeInfo } from '../lib/figuremeta';
import { confidenceLabel, rankCandidates, type ImageSignature } from '../lib/imagehash';
import { formatDate, formatRelativeDays } from '../lib/format';
import { persistPhoto } from '../lib/photos';
import { pickImage } from '../lib/pickImage';
import { analyzePhoto, trySignatureFromUri } from '../lib/signature';
import type { ScreenProps } from '../navigation';
import { colors, radius, spacing } from '../theme';

interface Match {
  figure: FigureWithItem;
  score: number;
}

const EMPTY_COUNTS: PhotoCounts = { loose: 0, boxed: 0, unknown: 0, total: 0 };

export default function ScanResultScreen({ route, navigation }: ScreenProps<'ScanResult'>) {
  const input = route.params;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [direct, setDirect] = useState<FigureWithItem | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [probe, setProbe] = useState<ImageSignature | null>(null);
  const [counts, setCounts] = useState<PhotoCounts>(EMPTY_COUNTS);
  const [photos, setPhotos] = useState<Signature[]>([]);
  const [addingPhoto, setAddingPhoto] = useState(false);

  /** Fotolage einer Figur nachladen – nach jedem Scan und nach jedem neuen Bild. */
  const loadPhotoState = useCallback(async (figureId: number) => {
    const [photoCounts, signatures] = await Promise.all([
      getPhotoCounts(figureId),
      listSignaturesFor(figureId),
    ]);
    setCounts(photoCounts);
    setPhotos(signatures);
  }, []);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (input.mode === 'barcode') {
        const figure = await findByBarcode(input.value);
        setDirect(figure);
        setMatches([]);
        await recordScan('barcode', input.value, figure?.id ?? null);
        // Auch bei einem eindeutigen Barcode-Treffer wird geprüft, ob
        // ausgepackte Referenzfotos vorliegen – der Code identifiziert nur
        // die Verpackung.
        if (figure) await loadPhotoState(figure.id);
        else setCounts(EMPTY_COUNTS);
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
  }, [input, loadPhotoState]);

  useEffect(() => {
    run();
  }, [run]);

  const applyStatus = useCallback(async (figureId: number, status: Status) => {
    await setStatus(figureId, status);
    const refreshed = await getFigure(figureId);
    if (refreshed) {
      setDirect((prev) => (prev?.id === figureId ? refreshed : prev));
      setMatches((prev) =>
        prev.map((m) => (m.figure.id === figureId ? { ...m, figure: refreshed } : m))
      );
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, []);

  /** Nimmt ein Referenzfoto auf und hängt es an die erkannte Figur. */
  const addPhoto = useCallback(
    async (figure: FigureWithItem, kind: PhotoKind) => {
      const uri = await pickImage('camera');
      if (!uri) return;
      setAddingPhoto(true);
      try {
        const analysis = await analyzePhoto(uri);
        const stored = await persistPhoto(uri);
        await addSignature(
          figure.id,
          analysis.signature.dhash,
          analysis.signature.hist,
          stored,
          kind
        );
        // Farben nur aus ausgepackten Aufnahmen ableiten – ein Kartonfoto
        // zeigt vor allem die Verpackung, nicht die Figur.
        if (kind === 'loose' && !figure.colors) {
          const serialized = serializeColors(analysis.colors);
          if (serialized) {
            await setFigureColors(figure.id, serialized);
            const refreshed = await getFigure(figure.id);
            if (refreshed) setDirect(refreshed);
          }
        }
        await loadPhotoState(figure.id);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch (e) {
        setError(
          e instanceof Error ? e.message : 'Das Foto konnte nicht verarbeitet werden.'
        );
      } finally {
        setAddingPhoto(false);
      }
    },
    [loadPhotoState]
  );

  /** Bei unbekanntem Barcode: direkt visuell weitersuchen. */
  const compareByPhoto = useCallback(async () => {
    const uri = await pickImage('camera');
    if (!uri) return;
    navigation.replace('ScanResult', { mode: 'photo', uri });
  }, [navigation]);

  const confirmMatch = useCallback(
    async (figureId: number) => {
      if (input.mode !== 'photo' || !probe) {
        navigation.navigate('FigureDetail', { id: figureId });
        return;
      }
      try {
        const stored = await persistPhoto(input.uri);
        // Ein Foto, das der visuellen Suche diente, zeigt die Figur selbst.
        await addSignature(figureId, probe.dhash, probe.hist, stored, 'loose');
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

  const code = input.mode === 'barcode' ? barcodeInfo(input.value) : null;

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {input.mode === 'photo' ? (
          <Image source={{ uri: input.uri }} style={styles.preview} contentFit="cover" />
        ) : (
          <View style={styles.barcodeChip}>
            <Text style={styles.barcodeChipLabel}>Gescannter Code</Text>
            <Text style={styles.barcodeChipValue}>{input.value}</Text>
            {code ? (
              <Text style={styles.barcodeChipMeta}>
                {code.format}
                {code.checksumValid ? ' · Prüfziffer stimmt' : ' · Prüfziffer passt nicht'}
                {code.country ? ` · ${code.country}` : ''}
                {code.likelyJapanese ? ' 🇯🇵' : ''}
              </Text>
            ) : null}
          </View>
        )}

        {error ? (
          <Card style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </Card>
        ) : null}

        {direct ? (
          <>
            <VerdictCard
              figure={direct}
              onStatus={applyStatus}
              onOpen={() => navigation.navigate('FigureDetail', { id: direct.id })}
            />
            <PhotoCheckCard
              counts={counts}
              photos={photos}
              busy={addingPhoto}
              onAddLoose={() => addPhoto(direct, 'loose')}
              onAddBoxed={() => addPhoto(direct, 'boxed')}
            />
          </>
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
              Tippe den richtigen Treffer an – das Foto wird dann als ausgepackte
              Referenz gespeichert und die Erkennung wird beim nächsten Mal besser.
            </Text>
          </View>
        ) : null}

        {!direct && matches.length === 0 && !error ? (
          <Card style={styles.unknownCard}>
            <Text style={styles.unknownEmoji}>🆕</Text>
            <Text style={styles.unknownTitle}>Noch nicht in deiner Datenbank</Text>
            <Text style={styles.unknownBody}>
              {input.mode === 'barcode'
                ? 'Zu diesem Barcode gibt es keinen Eintrag. Vielleicht besitzt du die Figur aber schon ausgepackt – dann findet sie der Bildabgleich.'
                : 'Kein ausreichend ähnliches Referenzfoto gefunden. Leg die Figur an oder ergänze bei einem vorhandenen Eintrag ein ausgepacktes Foto.'}
            </Text>
            {input.mode === 'barcode' ? (
              <Button
                label="Figur fotografieren und vergleichen"
                icon="📷"
                onPress={compareByPhoto}
                style={{ marginTop: spacing(4), alignSelf: 'stretch' }}
              />
            ) : null}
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

  const subtitle = [figure.line, figure.series, figure.manufacturer]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card style={[styles.verdict, { borderColor: accent }]}>
      <View style={[styles.verdictHeader, { backgroundColor: `${accent}1A` }]}>
        <Text style={styles.verdictEmoji}>{emoji}</Text>
        <Text style={[styles.verdictHeadline, { color: accent }]}>{headline}</Text>
      </View>

      <Pressable accessibilityRole="button" onPress={onOpen} style={styles.verdictBody}>
        <Text style={styles.verdictName}>{figure.name}</Text>
        {figure.character ? (
          <Text style={styles.verdictCharacter}>{figure.character}</Text>
        ) : null}
        {subtitle ? <Text style={styles.verdictSub}>{subtitle}</Text> : null}

        <View style={styles.verdictMeta}>
          <StatusBadge status={figure.status} />
          {(figure.quantity ?? 1) > 1 ? (
            <Text style={styles.verdictQuantity}>{figure.quantity}× vorhanden</Text>
          ) : null}
        </View>

        <ColorSwatches raw={figure.colors} />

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
  barcodeChipMeta: { fontSize: 12, color: colors.textDim, marginTop: spacing(1.5) },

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
  verdictCharacter: { fontSize: 14, color: colors.accent, fontWeight: '700' },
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
  matchHint: { fontSize: 12, color: colors.textFaint, lineHeight: 18, marginTop: spacing(1) },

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
