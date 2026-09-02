import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ColorSwatches } from '../components/PhotoCheck';
import { PhotoTray, type TrayPhoto } from '../components/PhotoTray';
import { Button, Card, Chip, Field, SectionTitle } from '../components/ui';
import {
  addSignature,
  clearStatus,
  createFigure,
  deleteSignature,
  getFigure,
  listSignaturesFor,
  setSignatureKind,
  setStatus,
  updateFigure,
} from '../db/repo';
import {
  CONDITION_META,
  PHOTO_KIND_META,
  STATUS_META,
  STATUS_ORDER,
  type Condition,
  type PhotoKind,
  type Status,
} from '../db/types';
import { describeBarcode, readBarcodeFromImage } from '../lib/barcodeFromImage';
import { serializeColors } from '../lib/colors';
import { QUICK_PICKS, parseFigureText } from '../lib/figuremeta';
import { formatDate, parseDateInput, parseMoneyInput } from '../lib/format';
import { isOcrAvailable, readTextFromImage } from '../lib/ocr';
import { deletePhoto, persistPhoto } from '../lib/photos';
import { pickImage } from '../lib/pickImage';
import { analyzePhoto } from '../lib/signature';
import type { ScreenProps } from '../navigation';
import { colors, radius, spacing } from '../theme';

export default function EditFigureScreen({ route, navigation }: ScreenProps<'EditFigure'>) {
  const { id, barcode: initialBarcode, photoUri: initialPhoto } = route.params ?? {};
  const isEdit = id != null;

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [smartBusy, setSmartBusy] = useState(false);
  const [smartInfo, setSmartInfo] = useState<string[] | null>(null);
  const [showOptional, setShowOptional] = useState(false);

  const [name, setName] = useState('');
  const [character, setCharacter] = useState('');
  const [line, setLine] = useState('');
  const [series, setSeries] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [scale, setScale] = useState('');
  const [barcode, setBarcode] = useState(initialBarcode ?? '');
  const [releaseDate, setReleaseDate] = useState('');
  const [msrp, setMsrp] = useState('');
  const [notes, setNotes] = useState('');
  const [colorsRaw, setColorsRaw] = useState<string | null>(null);

  const [photos, setPhotos] = useState<TrayPhoto[]>(
    initialPhoto ? [{ key: 'new:0', uri: initialPhoto, kind: 'loose' }] : []
  );
  const [primaryKey, setPrimaryKey] = useState<string | null>(
    initialPhoto ? 'new:0' : null
  );
  /** Bestehende Fotos, die beim Speichern entfernt werden. */
  const [removedSignatures, setRemovedSignatures] = useState<
    { id: number; uri: string }[]
  >([]);
  /** Ursprüngliche Arten, um beim Speichern nur echte Änderungen zu schreiben. */
  const originalKinds = useRef<Map<number, PhotoKind>>(new Map());
  const nextKey = useRef(initialPhoto ? 1 : 0);

  const [status, setStatusValue] = useState<Status | null>(null);
  const [condition, setCondition] = useState<Condition | null>(null);
  const [purchaseDate, setPurchaseDate] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [storage, setStorage] = useState('');

  useEffect(() => {
    navigation.setOptions({ title: isEdit ? 'Figur bearbeiten' : 'Neue Figur' });
  }, [isEdit, navigation]);

  useEffect(() => {
    if (id == null) return;
    let cancelled = false;
    (async () => {
      const [figure, signatures] = await Promise.all([
        getFigure(id),
        listSignaturesFor(id),
      ]);
      if (cancelled || !figure) {
        setLoading(false);
        return;
      }
      setName(figure.name);
      setCharacter(figure.character ?? '');
      setLine(figure.line ?? '');
      setSeries(figure.series ?? '');
      setManufacturer(figure.manufacturer ?? '');
      setScale(figure.scale ?? '');
      setBarcode(figure.barcode ?? '');
      setReleaseDate(figure.release_date ?? '');
      setMsrp(figure.msrp != null ? String(figure.msrp).replace('.', ',') : '');
      setNotes(figure.notes ?? '');
      setColorsRaw(figure.colors);
      setStatusValue(figure.status);
      setCondition(figure.condition);
      setPurchaseDate(figure.purchase_date ?? '');
      setPurchasePrice(
        figure.purchase_price != null ? String(figure.purchase_price).replace('.', ',') : ''
      );
      setStorage(figure.storage ?? '');

      const tray: TrayPhoto[] = signatures
        .filter((signature) => !!signature.photo_uri)
        .map((signature) => ({
          key: `sig:${signature.id}`,
          uri: signature.photo_uri as string,
          kind: signature.kind,
          signatureId: signature.id,
        }));
      setPhotos(tray);
      originalKinds.current = new Map(
        signatures.map((signature) => [signature.id, signature.kind])
      );
      const current = tray.find((photo) => photo.uri === figure.image_uri);
      setPrimaryKey(current?.key ?? tray[0]?.key ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  /* -------------------------------------------------------------- Fotos */

  const addPhoto = useCallback(
    async (kind: PhotoKind) => {
      const uri = await pickImage('camera');
      if (!uri) return;
      const key = `new:${nextKey.current++}`;
      setPhotos((prev) => [...prev, { key, uri, kind }]);
      setPrimaryKey((prev) => prev ?? (kind === 'barcode' ? null : key));
    },
    []
  );

  const onPressPhoto = useCallback(
    (photo: TrayPhoto) => {
      const meta = PHOTO_KIND_META[photo.kind];
      const kindOptions: PhotoKind[] = (['loose', 'boxed', 'barcode'] as PhotoKind[]).filter(
        (kind) => kind !== photo.kind
      );

      Alert.alert(
        'Bild bearbeiten',
        `Aktuell: ${meta.label}`,
        [
          ...(photo.kind === 'barcode' || photo.key === primaryKey
            ? []
            : [
                {
                  text: 'Als Hauptbild festlegen',
                  onPress: () => setPrimaryKey(photo.key),
                },
              ]),
          ...kindOptions.map((kind) => ({
            text: `Als ${PHOTO_KIND_META[kind].label} markieren`,
            onPress: () => {
              setPhotos((prev) =>
                prev.map((p) => (p.key === photo.key ? { ...p, kind } : p))
              );
              // Ein Barcode-Bild taugt nicht als Hauptbild.
              if (kind === 'barcode' && primaryKey === photo.key) setPrimaryKey(null);
            },
          })),
          {
            text: 'Entfernen',
            style: 'destructive' as const,
            onPress: () => {
              setPhotos((prev) => prev.filter((p) => p.key !== photo.key));
              if (photo.signatureId) {
                setRemovedSignatures((prev) => [
                  ...prev,
                  { id: photo.signatureId as number, uri: photo.uri },
                ]);
              }
              setPrimaryKey((prev) => (prev === photo.key ? null : prev));
            },
          },
          { text: 'Abbrechen', style: 'cancel' as const },
        ]
      );
    },
    [primaryKey]
  );

  /* --------------------------------------------------- Automatisch füllen */

  /**
   * Übernimmt erkannte Werte nur in leere Felder – eigene Eingaben werden
   * nie überschrieben.
   */
  const applyMeta = useCallback(
    (text: string, sourceLabel: string, extraLines: string[] = []) => {
      const meta = parseFigureText(text);
      const applied: string[] = [...extraLines];

      const fill = (
        value: string | undefined,
        current: string,
        setter: (v: string) => void,
        label: string
      ) => {
        if (value && !current.trim()) {
          setter(value);
          applied.push(`${label}: ${value}`);
        }
      };

      fill(meta.line, line, setLine, 'Produktlinie');
      fill(meta.manufacturer, manufacturer, setManufacturer, 'Hersteller');
      fill(meta.character, character, setCharacter, 'Charakter');
      fill(meta.series, series, setSeries, 'Reihe');
      fill(meta.scale, scale, setScale, 'Maßstab');
      fill(meta.name, name, setName, 'Name');
      fill(meta.releaseDate, releaseDate, setReleaseDate, 'Erscheinungsdatum');
      fill(meta.barcode, barcode, setBarcode, 'Barcode (aus dem Aufdruck)');

      // Der Kartonpreis steht in Yen; das UVP-Feld rechnet in Euro. Statt still
      // umzurechnen, landet er im Wortlaut in den Notizen.
      if (meta.priceNote && !notes.includes(meta.priceNote)) {
        const addition = `Preis laut Verpackung: ${meta.priceNote}`;
        setNotes((prev) => (prev.trim() ? `${prev}\n${addition}` : addition));
        applied.push(addition);
      }

      setSmartInfo(
        applied.length
          ? [`Aus ${sourceLabel} übernommen:`, ...applied]
          : [
              `Aus ${sourceLabel} ließ sich nichts Neues ableiten.`,
              'Entweder sind die Felder schon gefüllt, oder der Aufdruck war nicht lesbar.',
            ]
      );
    },
    [barcode, character, line, manufacturer, name, notes, releaseDate, scale, series]
  );

  /**
   * Ein Foto der Verpackung, aus dem alles gezogen wird: Barcode aus dem
   * Strichcode, Produktdaten aus dem Aufdruck (japanisch wie lateinisch), und
   * das Bild bleibt als Referenz erhalten.
   */
  const capturePackaging = useCallback(async () => {
    const uri = await pickImage('camera');
    if (!uri) return;
    setSmartBusy(true);
    setSmartInfo(null);
    try {
      const extras: string[] = [];

      // Strichcode zuerst: der ist eindeutig und schlägt jeden Textfund.
      const scanned = await readBarcodeFromImage(uri);
      if (scanned && !barcode.trim()) {
        setBarcode(scanned.value);
        extras.push(`Barcode: ${scanned.value} (${describeBarcode(scanned)})`);
      }

      const text = isOcrAvailable() ? await readTextFromImage(uri) : null;

      const key = `new:${nextKey.current++}`;
      setPhotos((prev) => [...prev, { key, uri, kind: 'boxed' }]);
      setPrimaryKey((prev) => prev ?? key);

      if (text) {
        applyMeta(text, 'dem Foto der Verpackung', extras);
      } else if (extras.length) {
        setSmartInfo(['Aus dem Foto der Verpackung übernommen:', ...extras]);
      } else {
        setSmartInfo([
          isOcrAvailable()
            ? 'Auf dem Foto war weder Text noch ein Barcode lesbar.'
            : 'Dieser Build enthält keine Texterkennung, und ein Barcode war nicht lesbar.',
          'Halte die Vorderseite formatfüllend, gerade und gut beleuchtet ins Bild.',
        ]);
      }
    } finally {
      setSmartBusy(false);
    }
  }, [applyMeta, barcode]);

  const smartFillFromName = useCallback(() => {
    if (!name.trim()) {
      Alert.alert('Kein Text', 'Tipp zuerst den Namen ein, dann leite ich daraus ab.');
      return;
    }
    applyMeta(name, 'dem Namen');
  }, [applyMeta, name]);

  /* -------------------------------------------------------------- Sichern */

  const save = useCallback(async () => {
    if (!name.trim()) {
      Alert.alert('Name fehlt', 'Ohne Namen lässt sich die Figur später nicht wiederfinden.');
      return;
    }

    const parsedRelease = releaseDate.trim() ? parseDateInput(releaseDate) : null;
    if (releaseDate.trim() && !parsedRelease) {
      Alert.alert('Datum unklar', 'Schreib das Erscheinungsdatum z. B. als 14.03.2026 oder 03/2026.');
      return;
    }
    const parsedPurchase = purchaseDate.trim() ? parseDateInput(purchaseDate) : null;
    if (purchaseDate.trim() && !parsedPurchase) {
      Alert.alert('Datum unklar', 'Schreib das Kaufdatum z. B. als 14.03.2026.');
      return;
    }

    setSaving(true);
    try {
      // Neue Fotos dauerhaft ablegen und auswerten.
      const prepared: {
        key: string;
        uri: string;
        kind: PhotoKind;
        analysis: Awaited<ReturnType<typeof analyzePhoto>> | null;
      }[] = [];

      for (const photo of photos) {
        if (photo.signatureId) continue;
        const stored = await persistPhoto(photo.uri);
        let analysis: Awaited<ReturnType<typeof analyzePhoto>> | null = null;
        try {
          analysis = await analyzePhoto(stored);
        } catch (e) {
          console.warn('[edit] Bildauswertung fehlgeschlagen:', e);
        }
        prepared.push({ key: photo.key, uri: stored, kind: photo.kind, analysis });
      }

      // Hauptbild auflösen – entweder ein bestehendes oder ein frisch abgelegtes.
      const primaryPhoto = photos.find((p) => p.key === primaryKey);
      const primaryUri = primaryPhoto
        ? (prepared.find((p) => p.key === primaryPhoto.key)?.uri ?? primaryPhoto.uri)
        : (prepared.find((p) => p.kind !== 'barcode')?.uri ?? null);

      // Farben aus einer ausgepackten Aufnahme ziehen.
      const colorSource =
        prepared.find((p) => p.kind === 'loose' && p.analysis) ??
        prepared.find((p) => p.kind !== 'barcode' && p.analysis);
      const nextColors = colorSource?.analysis
        ? (serializeColors(colorSource.analysis.colors) ?? colorsRaw)
        : colorsRaw;

      const payload = {
        name,
        series,
        manufacturer,
        scale,
        barcode,
        release_date: parsedRelease,
        msrp: parseMoneyInput(msrp),
        notes,
        image_uri: primaryUri,
        character,
        line,
        colors: nextColors,
      };

      let figureId: number;
      if (isEdit && id != null) {
        await updateFigure(id, payload);
        figureId = id;
      } else {
        figureId = await createFigure(payload);
      }

      if (status) {
        await setStatus(figureId, status, {
          quantity: status === 'duplicate' ? 2 : 1,
          condition,
          purchase_date: parsedPurchase,
          purchase_price: parseMoneyInput(purchasePrice),
          storage: storage.trim() || null,
        });
      } else if (isEdit) {
        await clearStatus(figureId);
      }

      for (const photo of prepared) {
        if (!photo.analysis) continue;
        await addSignature(
          figureId,
          photo.analysis.signature.dhash,
          photo.analysis.signature.hist,
          photo.uri,
          photo.kind
        );
      }

      // Geänderte Arten bestehender Fotos schreiben.
      for (const photo of photos) {
        if (!photo.signatureId) continue;
        if (originalKinds.current.get(photo.signatureId) !== photo.kind) {
          await setSignatureKind(photo.signatureId, photo.kind);
        }
      }

      for (const removed of removedSignatures) {
        await deleteSignature(removed.id);
        deletePhoto(removed.uri);
      }

      if (isEdit) {
        navigation.goBack();
      } else {
        navigation.replace('FigureDetail', { id: figureId });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unbekannter Fehler.';
      Alert.alert(
        'Speichern fehlgeschlagen',
        message.includes('UNIQUE')
          ? 'Zu diesem Barcode gibt es bereits eine Figur. Lass das Feld leer oder korrigiere den Code.'
          : message
      );
    } finally {
      setSaving(false);
    }
  }, [
    barcode, character, colorsRaw, condition, id, isEdit, line, manufacturer, msrp,
    name, navigation, notes, photos, primaryKey, purchaseDate, purchasePrice,
    releaseDate, removedSignatures, scale, series, status, storage,
  ]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const releasePreview = releaseDate.trim() ? parseDateInput(releaseDate) : null;
  const looseCount = photos.filter((p) => p.kind === 'loose').length;

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Card>
            <SectionTitle>Referenzbilder ({photos.length})</SectionTitle>
            <Text style={styles.body}>
              Nimm ruhig mehrere Aufnahmen aus verschiedenen Winkeln auf – das ist
              der wirksamste Hebel für die spätere Wiedererkennung. Ein Bild
              antippen, um Art zu ändern, es zum Hauptbild zu machen oder es zu
              entfernen.
            </Text>

            <View style={styles.trayWrap}>
              <PhotoTray photos={photos} primaryKey={primaryKey} onPressPhoto={onPressPhoto} />
            </View>

            <View style={styles.photoButtons}>
              <Button
                label="Ausgepacktes Foto"
                icon="📷"
                variant={looseCount === 0 ? 'primary' : 'secondary'}
                onPress={() => addPhoto('loose')}
                disabled={smartBusy || saving}
              />
              <Button
                label={smartBusy ? 'Verpackung wird gelesen …' : 'Verpackung fotografieren'}
                icon="📦"
                variant={looseCount === 0 ? 'secondary' : 'primary'}
                onPress={capturePackaging}
                loading={smartBusy}
              />
            </View>

            <Text style={styles.hint}>
              Das Foto der Verpackung wird direkt ausgewertet: Barcode aus dem
              Strichcode, Name, Hersteller, Produktlinie, Maßstab und
              Erscheinungsdatum aus dem Aufdruck – japanische Schrift
              eingeschlossen. Bereits gefüllte Felder bleiben unangetastet.
            </Text>

            {smartInfo ? (
              <View style={styles.infoBox}>
                {smartInfo.map((row, index) => (
                  <Text
                    key={index}
                    style={[styles.infoBoxText, index === 0 ? styles.infoBoxHead : null]}
                  >
                    {index === 0 ? row : `• ${row}`}
                  </Text>
                ))}
              </View>
            ) : null}

            <Button
              label="Aus dem eingetippten Namen ableiten"
              icon="✨"
              variant="ghost"
              onPress={smartFillFromName}
              disabled={smartBusy}
              style={{ marginTop: spacing(2) }}
            />

            <Text style={styles.hint}>
              Das Hauptbild (★) erscheint in der Sammlungsliste. Barcode-Aufnahmen
              bleiben vom Bildabgleich ausgenommen – sonst würden sie sich
              untereinander ähneln und Fehltreffer erzeugen.
            </Text>
          </Card>

          <Card>
            <SectionTitle>Figur</SectionTitle>
            <Field
              label="Name *"
              value={name}
              onChangeText={setName}
              placeholder="z. B. Nendoroid Hatsune Miku"
              autoCapitalize="words"
            />

            <Field
              label="Produktlinie"
              value={line}
              onChangeText={setLine}
              placeholder="z. B. Nendoroid"
              autoCapitalize="words"
            />
            <QuickPicks options={QUICK_PICKS.lines} value={line} onPick={setLine} />

            <Field
              label="Reihe"
              value={series}
              onChangeText={setSeries}
              placeholder="z. B. Snow Miku"
              autoCapitalize="words"
            />
            <QuickPicks options={QUICK_PICKS.series} value={series} onPick={setSeries} />

            <Field
              label="Hersteller"
              value={manufacturer}
              onChangeText={setManufacturer}
              placeholder="z. B. Good Smile Company"
              autoCapitalize="words"
            />
            <QuickPicks
              options={QUICK_PICKS.manufacturers}
              value={manufacturer}
              onPick={setManufacturer}
            />

            <Field
              label="Maßstab / Größe"
              value={scale}
              onChangeText={setScale}
              placeholder="z. B. 1/7 oder 18 cm"
              autoCapitalize="none"
            />
            <Field
              label="Barcode (EAN/JAN)"
              value={barcode}
              onChangeText={setBarcode}
              placeholder="Scannen, fotografieren oder eintippen"
              keyboardType="number-pad"
              hint="Mit hinterlegtem Barcode erkennt der Scan die Verpackung sofort."
            />
            <Field
              label="Erscheinungsdatum"
              value={releaseDate}
              onChangeText={setReleaseDate}
              placeholder="14.03.2026 oder 03/2026"
              autoCapitalize="none"
              hint={
                releasePreview
                  ? `Wird gespeichert als ${formatDate(releasePreview)}`
                  : 'Liegt das Datum in der Zukunft, gilt die Figur als „erscheint bald".'
              }
            />
            <Field
              label="Notizen"
              value={notes}
              onChangeText={setNotes}
              placeholder="Variante, Exklusivität, Fundort …"
              multiline
            />

            {colorsRaw ? (
              <View style={styles.colorBlock}>
                <SectionTitle>Erkannte Farben</SectionTitle>
                <ColorSwatches raw={colorsRaw} />
                <Text style={styles.hint}>
                  Automatisch aus dem Bild ermittelt und über die Suche auffindbar.
                </Text>
              </View>
            ) : null}
          </Card>

          <Card>
            <SectionTitle>Mein Status</SectionTitle>
            <View style={styles.chipRow}>
              {STATUS_ORDER.map((s) => (
                <Chip
                  key={s}
                  label={STATUS_META[s].label}
                  color={STATUS_META[s].color}
                  active={status === s}
                  onPress={() => setStatusValue((prev) => (prev === s ? null : s))}
                />
              ))}
            </View>

          </Card>

          <Card>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showOptional }}
              onPress={() => setShowOptional((v) => !v)}
              style={styles.optionalToggle}
            >
              <SectionTitle style={{ marginBottom: 0 }}>
                Weitere Angaben (optional)
              </SectionTitle>
              <Text style={styles.optionalChevron}>{showOptional ? '▲' : '▼'}</Text>
            </Pressable>

            {!showOptional ? (
              <Text style={styles.body}>
                Charakter, Zustand, Kaufdatum und Preis – nichts davon wird
                gebraucht, um eine Figur anzulegen.
              </Text>
            ) : (
              <View style={styles.optionalBody}>
                <Field
                  label="Charakter"
                  value={character}
                  onChangeText={setCharacter}
                  placeholder="Wird meist aus dem Aufdruck erkannt"
                  autoCapitalize="words"
                />
                <QuickPicks
                  options={QUICK_PICKS.characters}
                  value={character}
                  onPick={setCharacter}
                />

                <Field
                  label="UVP"
                  value={msrp}
                  onChangeText={setMsrp}
                  placeholder="24,99"
                  keyboardType="numeric"
                  hint="In Euro. Ein Yen-Preis vom Karton landet in den Notizen."
                />

                <SectionTitle style={styles.subSection}>Zustand</SectionTitle>
                <View style={styles.chipRow}>
                  {(Object.keys(CONDITION_META) as Condition[]).map((c) => (
                    <Chip
                      key={c}
                      label={CONDITION_META[c]}
                      active={condition === c}
                      onPress={() => setCondition((prev) => (prev === c ? null : c))}
                    />
                  ))}
                </View>

                <View style={styles.spacer} />
                <Field
                  label="Gekauft am"
                  value={purchaseDate}
                  onChangeText={setPurchaseDate}
                  placeholder="14.03.2026"
                  autoCapitalize="none"
                />
                <Field
                  label="Kaufpreis"
                  value={purchasePrice}
                  onChangeText={setPurchasePrice}
                  placeholder="19,99"
                  keyboardType="numeric"
                />
                <Field
                  label="Lagerort"
                  value={storage}
                  onChangeText={setStorage}
                  placeholder="Vitrine links, Kiste 3 …"
                />
              </View>
            )}
          </Card>

          <View style={styles.actions}>
            <Button
              label={isEdit ? 'Änderungen speichern' : 'Figur anlegen'}
              onPress={save}
              loading={saving}
            />
            <Button label="Abbrechen" variant="ghost" onPress={() => navigation.goBack()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Vorschlags-Chips unter einem Feld – ein Tipp setzt den Wert. */
function QuickPicks({
  options,
  value,
  onPick,
}: {
  options: string[];
  value: string;
  onPick: (v: string) => void;
}) {
  return (
    <View style={styles.quickPickRow}>
      {options.map((option) => (
        <Chip
          key={option}
          label={option}
          active={value.trim().toLowerCase() === option.toLowerCase()}
          onPress={() => onPick(value.trim() === option ? '' : option)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  centered: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing(4), gap: spacing(4), paddingBottom: spacing(12) },

  body: { fontSize: 13, color: colors.textDim, lineHeight: 19 },
  hint: { fontSize: 12, color: colors.textFaint, marginTop: spacing(3), lineHeight: 17 },

  trayWrap: { marginTop: spacing(3.5) },
  photoButtons: { gap: spacing(2.5), marginTop: spacing(3.5) },

  smartButtons: { gap: spacing(2.5), marginTop: spacing(3.5) },
  infoBox: {
    marginTop: spacing(3.5),
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing(3),
    gap: spacing(1),
  },
  infoBoxText: { fontSize: 13, color: colors.textDim, lineHeight: 19 },
  infoBoxHead: { color: colors.text, fontWeight: '700' },

  quickPickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(1.5),
    marginTop: -spacing(2),
    marginBottom: spacing(4),
  },

  colorBlock: { marginTop: spacing(2) },
  optionalToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing(2),
  },
  optionalChevron: { color: colors.textFaint, fontSize: 12, fontWeight: '700' },
  optionalBody: { marginTop: spacing(3) },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  subSection: { marginTop: spacing(5) },
  spacer: { height: spacing(5) },

  actions: { gap: spacing(2) },
});
