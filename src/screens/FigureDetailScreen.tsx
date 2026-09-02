import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StatusBadge } from '../components/FigureCard';
import { ColorSwatches, PhotoKindBadge } from '../components/PhotoCheck';
import { Button, Card, Row, SectionTitle } from '../components/ui';
import {
  addSignature,
  clearStatus,
  deleteFigure,
  deleteSignature,
  fillMissingFigureFields,
  getFigure,
  listSignaturesFor,
  setFigureBarcode,
  setFigureColors,
  setPrimaryImage,
  setSignatureKind,
  setStatus,
} from '../db/repo';
import {
  CONDITION_META,
  PHOTO_KIND_META,
  STATUS_META,
  STATUS_ORDER,
  daysUntil,
  isUpcoming,
  type FigureWithItem,
  type PhotoKind,
  type Signature,
  type Status,
} from '../db/types';
import { formatDate, formatMoney, formatRelativeDays } from '../lib/format';
import { describeBarcode, readBarcodeFromImage } from '../lib/barcodeFromImage';
import { serializeColors } from '../lib/colors';
import { parseFigureText } from '../lib/figuremeta';
import { isOcrAvailable, readTextFromImage } from '../lib/ocr';
import { pickImage } from '../lib/pickImage';
import { deletePhoto, persistPhoto } from '../lib/photos';
import { analyzePhoto } from '../lib/signature';
import type { ScreenProps } from '../navigation';
import { colors, radius, spacing } from '../theme';


/** Spaltennamen für die Rückmeldung nach dem Auswerten der Verpackung. */
const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  series: 'Reihe',
  manufacturer: 'Hersteller',
  scale: 'Maßstab',
  barcode: 'Barcode',
  release_date: 'Erscheinungsdatum',
  character: 'Charakter',
  line: 'Produktlinie',
};

export default function FigureDetailScreen({ route, navigation }: ScreenProps<'FigureDetail'>) {
  const { id } = route.params;
  const [figure, setFigure] = useState<FigureWithItem | null>(null);
  const [signatures, setSignatures] = useState<Signature[]>([]);
  const [loading, setLoading] = useState(true);
  const [addingPhoto, setAddingPhoto] = useState(false);

  const load = useCallback(async () => {
    const [row, sigs] = await Promise.all([getFigure(id), listSignaturesFor(id)]);
    setFigure(row);
    setSignatures(sigs);
    setLoading(false);
    if (row) navigation.setOptions({ title: row.name });
  }, [id, navigation]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const changeStatus = useCallback(
    async (status: Status) => {
      if (!figure) return;
      if (figure.status === status) {
        await clearStatus(figure.id);
      } else {
        await setStatus(figure.id, status, { quantity: figure.quantity ?? undefined });
      }
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      load();
    },
    [figure, load]
  );

  const changeQuantity = useCallback(
    async (delta: number) => {
      if (!figure?.status) return;
      const next = Math.max(1, (figure.quantity ?? 1) + delta);
      await setStatus(figure.id, next > 1 ? 'duplicate' : 'owned', { quantity: next });
      load();
    },
    [figure, load]
  );

  const addReferencePhoto = useCallback(
    async (kind: PhotoKind) => {
      if (!figure) return;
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
        // Farben stammen nur aus ausgepackten Aufnahmen – ein Kartonfoto zeigt
        // die Verpackung, nicht die Figur.
        if (kind === 'loose' && !figure.colors) {
          const serialized = serializeColors(analysis.colors);
          if (serialized) await setFigureColors(figure.id, serialized);
        }
        load();
      } catch (error) {
        Alert.alert(
          'Referenzfoto fehlgeschlagen',
          error instanceof Error ? error.message : 'Das Bild konnte nicht ausgewertet werden.'
        );
      } finally {
        setAddingPhoto(false);
      }
    },
    [figure, load]
  );

  /**
   * Verpackung nachträglich auswerten. Gedacht für Figuren, die man zuerst nur
   * ausgepackt fotografiert hat – der Karton taucht oft erst später wieder auf.
   * Liest Barcode und Aufdruck und füllt damit alles, was noch leer ist.
   */
  const capturePackaging = useCallback(async () => {
    if (!figure) return;
    const uri = await pickImage('camera');
    if (!uri) return;
    setAddingPhoto(true);
    try {
      const scanned = await readBarcodeFromImage(uri);
      const text = isOcrAvailable() ? await readTextFromImage(uri) : null;
      const meta = text ? parseFigureText(text) : null;
      const stored = await persistPhoto(uri);

      // Das Foto bleibt als Beleg erhalten, zählt aber nicht fürs Matching.
      try {
        const analysis = await analyzePhoto(stored);
        await addSignature(
          figure.id,
          analysis.signature.dhash,
          analysis.signature.hist,
          stored,
          'barcode'
        );
      } catch (e) {
        console.warn('[detail] Verpackungsfoto konnte nicht ausgewertet werden:', e);
      }

      const summary: string[] = [];
      const code = scanned?.value ?? meta?.barcode;
      if (code && !figure.barcode) {
        await setFigureBarcode(figure.id, code);
        summary.push(
          `Barcode: ${code}${scanned ? ` (${describeBarcode(scanned)})` : ' (aus dem Aufdruck)'}`
        );
      }

      if (meta) {
        const filled = await fillMissingFigureFields(figure.id, {
          name: meta.name ?? null,
          series: meta.series ?? null,
          manufacturer: meta.manufacturer ?? null,
          scale: meta.scale ?? null,
          release_date: meta.releaseDate ?? null,
          character: meta.character ?? null,
          line: meta.line ?? null,
        });
        for (const column of filled) {
          summary.push(FIELD_LABELS[column] ?? column);
        }
      }

      Alert.alert(
        summary.length ? 'Von der Verpackung übernommen' : 'Nichts Neues gefunden',
        summary.length
          ? `${summary.join('\n')}\n\nBereits gefüllte Felder wurden nicht angetastet.`
          : 'Auf dem Foto war weder ein Barcode noch verwertbarer Text zu lesen, oder alle Felder sind schon gefüllt. ' +
              'Halte die Vorderseite formatfüllend, gerade und gut beleuchtet ins Bild.'
      );
      load();
    } catch (error) {
      Alert.alert(
        'Fehlgeschlagen',
        error instanceof Error ? error.message : 'Das Bild konnte nicht verarbeitet werden.'
      );
    } finally {
      setAddingPhoto(false);
    }
  }, [figure, load]);

  /** Lange gedrückt: Hauptbild setzen, Art ändern oder Foto löschen. */
  const editReferencePhoto = useCallback(
    (signature: Signature) => {
      const figureId = id;
      Alert.alert(
        'Referenzfoto',
        `Aktuell: ${PHOTO_KIND_META[signature.kind].label}`,
        [
          ...(signature.photo_uri && signature.kind !== 'barcode'
            ? [
                {
                  text: 'Als Hauptbild festlegen',
                  onPress: async () => {
                    await setPrimaryImage(figureId, signature.photo_uri);
                    load();
                  },
                },
              ]
            : []),
          {
            text: 'Als ausgepackt markieren',
            onPress: async () => {
              await setSignatureKind(signature.id, 'loose');
              load();
            },
          },
          {
            text: 'Als Verpackung markieren',
            onPress: async () => {
              await setSignatureKind(signature.id, 'boxed');
              load();
            },
          },
          {
            text: 'Löschen',
            style: 'destructive',
            onPress: async () => {
              await deleteSignature(signature.id);
              deletePhoto(signature.photo_uri);
              load();
            },
          },
          { text: 'Abbrechen', style: 'cancel' },
        ]
      );
    },
    [id, load]
  );

  const remove = useCallback(() => {
    if (!figure) return;
    Alert.alert(
      'Figur löschen?',
      `„${figure.name}" wird mit allen Referenzfotos entfernt. Das lässt sich nicht rückgängig machen.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Löschen',
          style: 'destructive',
          onPress: async () => {
            for (const signature of signatures) deletePhoto(signature.photo_uri);
            deletePhoto(figure.image_uri);
            await deleteFigure(figure.id);
            navigation.goBack();
          },
        },
      ]
    );
  }, [figure, navigation, signatures]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  if (!figure) {
    return (
      <View style={styles.centered}>
        <Text style={styles.missing}>Diese Figur gibt es nicht mehr.</Text>
        <Button label="Zurück" variant="secondary" onPress={() => navigation.goBack()} />
      </View>
    );
  }

  const upcoming = isUpcoming(figure.release_date);
  const meta = figure.status ? STATUS_META[figure.status] : null;
  const looseCount = signatures.filter((s) => s.kind === 'loose').length;

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        {figure.image_uri ? (
          <Image source={{ uri: figure.image_uri }} style={styles.hero} contentFit="cover" />
        ) : (
          <View style={[styles.hero, styles.heroEmpty]}>
            <Text style={styles.heroLetter}>
              {figure.name.trim().charAt(0).toUpperCase() || '?'}
            </Text>
          </View>
        )}

        <View style={styles.titleBlock}>
          <Text style={styles.name}>{figure.name}</Text>
          {figure.character ? (
            <Text style={styles.character}>{figure.character}</Text>
          ) : null}
          {[figure.line, figure.series, figure.manufacturer, figure.scale].filter(Boolean).length > 0 ? (
            <Text style={styles.subtitle}>
              {[figure.line, figure.series, figure.manufacturer, figure.scale]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
          <ColorSwatches raw={figure.colors} />
          <View style={styles.badgeRow}>
            <StatusBadge status={figure.status} />
            {meta ? <Text style={styles.verdictText}>{meta.verdict}</Text> : null}
          </View>
        </View>

        {upcoming && figure.release_date ? (
          <Card style={styles.releaseCard}>
            <Text style={styles.releaseTitle}>
              ⏳ Erscheint {formatRelativeDays(daysUntil(figure.release_date))}
            </Text>
            <Text style={styles.releaseSub}>{formatDate(figure.release_date)}</Text>
          </Card>
        ) : null}

        <Card>
          <SectionTitle>Status</SectionTitle>
          <View style={styles.statusGrid}>
            {STATUS_ORDER.map((status) => {
              const active = figure.status === status;
              const statusMeta = STATUS_META[status];
              return (
                <Pressable
                  key={status}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => changeStatus(status)}
                  style={({ pressed }) => [
                    styles.statusButton,
                    {
                      borderColor: active ? statusMeta.color : colors.border,
                      backgroundColor: active ? `${statusMeta.color}22` : colors.surfaceAlt,
                    },
                    pressed ? { opacity: 0.75 } : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusButtonText,
                      { color: active ? statusMeta.color : colors.textDim },
                    ]}
                  >
                    {statusMeta.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {figure.status ? (
            <Text style={styles.statusHint}>
              Nochmal auf den aktiven Status tippen setzt ihn zurück.
            </Text>
          ) : null}

          {figure.status === 'owned' || figure.status === 'duplicate' ? (
            <View style={styles.quantityRow}>
              <Text style={styles.quantityLabel}>Anzahl</Text>
              <View style={styles.stepper}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Anzahl verringern"
                  onPress={() => changeQuantity(-1)}
                  style={styles.stepperButton}
                >
                  <Text style={styles.stepperText}>−</Text>
                </Pressable>
                <Text style={styles.quantityValue}>{figure.quantity ?? 1}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Anzahl erhöhen"
                  onPress={() => changeQuantity(1)}
                  style={styles.stepperButton}
                >
                  <Text style={styles.stepperText}>+</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>Details</SectionTitle>
          {figure.barcode ? <Row label="Barcode" value={figure.barcode} /> : null}
          {figure.release_date ? (
            <Row label="Erscheint" value={formatDate(figure.release_date)} />
          ) : null}
          {figure.msrp != null ? <Row label="UVP" value={formatMoney(figure.msrp)} /> : null}
          {figure.condition ? (
            <Row label="Zustand" value={CONDITION_META[figure.condition]} />
          ) : null}
          {figure.purchase_date ? (
            <Row label="Gekauft am" value={formatDate(figure.purchase_date)} />
          ) : null}
          {figure.purchase_price != null ? (
            <Row label="Kaufpreis" value={formatMoney(figure.purchase_price)} />
          ) : null}
          {figure.storage ? <Row label="Lagerort" value={figure.storage} /> : null}
          {!figure.barcode &&
          !figure.release_date &&
          figure.msrp == null &&
          !figure.purchase_date &&
          !figure.storage ? (
            <Text style={styles.emptyDetail}>Noch keine Details hinterlegt.</Text>
          ) : null}
        </Card>

        {figure.notes || figure.item_notes ? (
          <Card>
            <SectionTitle>Notizen</SectionTitle>
            {figure.notes ? <Text style={styles.notes}>{figure.notes}</Text> : null}
            {figure.item_notes ? (
              <Text style={[styles.notes, figure.notes ? { marginTop: spacing(3) } : null]}>
                {figure.item_notes}
              </Text>
            ) : null}
          </Card>
        ) : null}

        <Card>
          <SectionTitle>
            Referenzfotos ({looseCount} ausgepackt, {signatures.length - looseCount} sonstige)
          </SectionTitle>
          <Text style={styles.refHint}>
            Je mehr Aufnahmen aus verschiedenen Winkeln hier liegen, desto
            zuverlässiger erkennt der Foto-Scan diese Figur wieder. Ausgepackte
            Aufnahmen zählen dabei am meisten.
          </Text>
          {signatures.length > 0 ? (
            <View style={styles.refGrid}>
              {signatures.map((signature) => (
                <Pressable
                  key={signature.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Referenzfoto, ${PHOTO_KIND_META[signature.kind].label}`}
                  onLongPress={() => editReferencePhoto(signature)}
                  style={[
                    styles.refItem,
                    signature.photo_uri && signature.photo_uri === figure.image_uri
                      ? styles.refItemPrimary
                      : null,
                  ]}
                >
                  {signature.photo_uri ? (
                    <Image
                      source={{ uri: signature.photo_uri }}
                      style={styles.refImage}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.refImage, styles.refImageEmpty]}>
                      <Text style={styles.refHashText}>{signature.dhash.slice(0, 6)}</Text>
                    </View>
                  )}
                  <View style={styles.refBadge}>
                    <PhotoKindBadge kind={signature.kind} />
                  </View>
                  {signature.photo_uri && signature.photo_uri === figure.image_uri ? (
                    <View style={styles.refPrimaryBadge}>
                      <Text style={styles.refPrimaryBadgeText}>★</Text>
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          ) : null}
          {!figure.barcode ? (
            <View style={styles.looseWarning}>
              <Text style={styles.looseWarningText}>
                🔢 Kein Barcode hinterlegt. Fotografiere die Verpackung, sobald
                der Karton greifbar ist – Barcode und fehlende Angaben werden
                daraus übernommen.
              </Text>
            </View>
          ) : null}
          {looseCount === 0 ? (
            <View style={styles.looseWarning}>
              <Text style={styles.looseWarningText}>
                ⚠️ Noch kein ausgepacktes Foto. Ohne eines lässt sich diese Figur
                außerhalb der Verpackung nicht per Kamera wiedererkennen.
              </Text>
            </View>
          ) : null}
          <View style={styles.refButtons}>
            <Button
              label={addingPhoto ? 'Wird ausgewertet …' : 'Ausgepacktes Foto'}
              icon="📷"
              variant={looseCount === 0 ? 'primary' : 'secondary'}
              loading={addingPhoto}
              onPress={() => addReferencePhoto('loose')}
            />
            <Button
              label="Foto der Verpackung"
              icon="📦"
              variant="secondary"
              disabled={addingPhoto}
              onPress={() => addReferencePhoto('boxed')}
            />
            <Button
              label={figure.barcode ? 'Verpackung neu auswerten' : 'Verpackung auswerten'}
              icon="🔢"
              variant="secondary"
              disabled={addingPhoto}
              onPress={capturePackaging}
            />
          </View>
          {signatures.length > 0 ? (
            <Text style={styles.refDeleteHint}>
              Ein Bild lange gedrückt halten, um es zum Hauptbild zu machen, die
              Art zu ändern oder es zu löschen. Das Hauptbild (★) erscheint in
              der Sammlungsliste.
            </Text>
          ) : null}
        </Card>

        <View style={styles.actions}>
          <Button
            label="Bearbeiten"
            icon="✏️"
            onPress={() => navigation.navigate('EditFigure', { id: figure.id })}
          />
          <Button label="Figur löschen" variant="danger" onPress={remove} />
        </View>
      </ScrollView>
    </SafeAreaView>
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
    padding: spacing(6),
  },
  missing: { color: colors.textDim, fontSize: 15 },
  content: { padding: spacing(4), gap: spacing(4), paddingBottom: spacing(10) },

  hero: { width: '100%', height: 240, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  heroEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroLetter: { fontSize: 72, fontWeight: '800', color: colors.textFaint },

  titleBlock: { gap: spacing(1.5) },
  name: { fontSize: 24, fontWeight: '800', color: colors.text, lineHeight: 30 },
  subtitle: { fontSize: 14, color: colors.textDim },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing(3), marginTop: spacing(1) },
  verdictText: { fontSize: 13, color: colors.textDim, flex: 1 },

  releaseCard: { backgroundColor: '#F472B614', borderColor: '#F472B655' },
  releaseTitle: { fontSize: 15, fontWeight: '800', color: '#F472B6' },
  releaseSub: { fontSize: 13, color: colors.textDim, marginTop: spacing(1) },

  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  statusButton: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing(3.5),
    paddingVertical: spacing(2.5),
  },
  statusButtonText: { fontSize: 13, fontWeight: '700' },
  statusHint: { fontSize: 12, color: colors.textFaint, marginTop: spacing(3) },

  quantityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing(4),
    paddingTop: spacing(4),
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  quantityLabel: { fontSize: 14, color: colors.textDim, fontWeight: '600' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing(4) },
  stepperButton: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperText: { fontSize: 20, fontWeight: '700', color: colors.text, lineHeight: 24 },
  quantityValue: { fontSize: 18, fontWeight: '800', color: colors.text, minWidth: 28, textAlign: 'center' },

  emptyDetail: { fontSize: 14, color: colors.textFaint },
  notes: { fontSize: 14, color: colors.text, lineHeight: 21 },

  refHint: { fontSize: 12, color: colors.textFaint, lineHeight: 18, marginBottom: spacing(3) },
  refGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  refItem: { width: 76, height: 76 },
  refImage: { width: 76, height: 76, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  refImageEmpty: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  refHashText: { fontSize: 10, color: colors.textFaint, fontWeight: '700' },
  refDeleteHint: { fontSize: 11, color: colors.textFaint, marginTop: spacing(2.5), textAlign: 'center' },
  refBadge: { position: 'absolute', left: 2, bottom: 2 },
  refItemPrimary: {
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: radius.sm,
  },
  refPrimaryBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    backgroundColor: colors.accent,
    borderRadius: 8,
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refPrimaryBadgeText: { fontSize: 10, color: '#04121F', fontWeight: '800' },
  refButtons: { gap: spacing(2.5), marginTop: spacing(3) },
  looseWarning: {
    marginTop: spacing(3),
    backgroundColor: '#FBBF2414',
    borderWidth: 1,
    borderColor: '#FBBF2455',
    borderRadius: radius.md,
    padding: spacing(3),
  },
  looseWarningText: { fontSize: 13, color: '#FBBF24', lineHeight: 19 },
  character: { fontSize: 15, color: colors.accent, fontWeight: '700' },

  actions: { gap: spacing(2.5) },
});
