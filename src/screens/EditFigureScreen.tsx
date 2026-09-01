import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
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
import { Button, Card, Chip, Field, SectionTitle } from '../components/ui';
import {
  addSignature,
  clearStatus,
  createFigure,
  getFigure,
  setStatus,
  updateFigure,
} from '../db/repo';
import {
  CONDITION_META,
  STATUS_META,
  STATUS_ORDER,
  type Condition,
  type Status,
} from '../db/types';
import { serializeColors } from '../lib/colors';
import { QUICK_PICKS, parseFigureText } from '../lib/figuremeta';
import { formatDate, parseDateInput, parseMoneyInput } from '../lib/format';
import { isOcrAvailable, readTextFromImage } from '../lib/ocr';
import { askImageSource, pickImage } from '../lib/pickImage';
import { persistPhoto } from '../lib/photos';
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
  const [imageUri, setImageUri] = useState<string | null>(initialPhoto ?? null);
  /** Nur ein neu gewähltes Bild muss persistiert und ausgewertet werden. */
  const [imageIsNew, setImageIsNew] = useState(!!initialPhoto);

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
      const figure = await getFigure(id);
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
      setImageUri(figure.image_uri);
      setImageIsNew(false);
      setStatusValue(figure.status);
      setCondition(figure.condition);
      setPurchaseDate(figure.purchase_date ?? '');
      setPurchasePrice(
        figure.purchase_price != null ? String(figure.purchase_price).replace('.', ',') : ''
      );
      setStorage(figure.storage ?? '');
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  const choosePhoto = useCallback(() => {
    askImageSource(async (source) => {
      const uri = await pickImage(source);
      if (!uri) return;
      setImageUri(uri);
      setImageIsNew(true);
    });
  }, []);

  /**
   * Übernimmt erkannte Werte nur in leere Felder – eigene Eingaben werden
   * nie überschrieben.
   */
  const applyMeta = useCallback(
    (text: string, sourceLabel: string) => {
      const meta = parseFigureText(text);
      const applied: string[] = [];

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

      setSmartInfo(
        applied.length
          ? [`Aus ${sourceLabel} übernommen:`, ...applied]
          : [
              `Aus ${sourceLabel} ließ sich nichts Neues ableiten.`,
              'Entweder sind die Felder schon gefüllt, oder der Text war nicht eindeutig.',
            ]
      );
    },
    [character, line, manufacturer, name, scale, series]
  );

  /** OCR auf einem Foto der Verpackung. */
  const smartFillFromPhoto = useCallback(async () => {
    if (!isOcrAvailable()) {
      Alert.alert(
        'Texterkennung nicht verfügbar',
        'Dieser Build enthält keine Texterkennung. Tipp den Namen ein und nutze „Aus dem Namen ableiten".'
      );
      return;
    }
    const uri = await pickImage('camera');
    if (!uri) return;
    setSmartBusy(true);
    setSmartInfo(null);
    try {
      const text = await readTextFromImage(uri);
      if (!text) {
        setSmartInfo([
          'Auf dem Bild war kein lesbarer Text.',
          'Halte die Vorderseite des Kartons formatfüllend und gut beleuchtet ins Bild.',
        ]);
        return;
      }
      applyMeta(text, 'dem Kartonfoto');
      if (!imageUri) {
        setImageUri(uri);
        setImageIsNew(true);
      }
    } finally {
      setSmartBusy(false);
    }
  }, [applyMeta, imageUri]);

  const smartFillFromName = useCallback(() => {
    if (!name.trim()) {
      Alert.alert('Kein Text', 'Tipp zuerst den Namen ein, dann leite ich daraus ab.');
      return;
    }
    applyMeta(name, 'dem Namen');
  }, [applyMeta, name]);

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
      let storedImage = imageUri;
      let analysis: Awaited<ReturnType<typeof analyzePhoto>> | null = null;
      let nextColors = colorsRaw;

      if (imageUri && imageIsNew) {
        storedImage = await persistPhoto(imageUri);
        try {
          analysis = await analyzePhoto(storedImage);
          nextColors = serializeColors(analysis.colors) ?? colorsRaw;
        } catch (e) {
          console.warn('[edit] Bildauswertung fehlgeschlagen:', e);
        }
      }

      const payload = {
        name,
        series,
        manufacturer,
        scale,
        barcode,
        release_date: parsedRelease,
        msrp: parseMoneyInput(msrp),
        notes,
        image_uri: storedImage,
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

      // Das Titelbild taugt zugleich als Referenz für die visuelle Erkennung.
      // Als "ausgepackt" gilt es nur, wenn die Figur nicht als OVP erfasst ist.
      if (storedImage && analysis) {
        await addSignature(
          figureId,
          analysis.signature.dhash,
          analysis.signature.hist,
          storedImage,
          condition === 'mib' ? 'boxed' : 'loose'
        );
      }

      if (isEdit) {
        // Die Detailseite liegt bereits im Stack und lädt beim Fokus neu.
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
    barcode, character, colorsRaw, condition, id, imageIsNew, imageUri, isEdit, line,
    manufacturer, msrp, name, navigation, notes, purchaseDate, purchasePrice,
    releaseDate, scale, series, status, storage,
  ]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  const releasePreview = releaseDate.trim() ? parseDateInput(releaseDate) : null;

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bild wählen"
            onPress={choosePhoto}
            style={styles.imagePicker}
          >
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.image} contentFit="cover" />
            ) : (
              <View style={[styles.image, styles.imageEmpty]}>
                <Text style={styles.imageEmptyIcon}>📷</Text>
                <Text style={styles.imageEmptyText}>Bild hinzufügen</Text>
              </View>
            )}
            {imageUri ? <Text style={styles.imageChange}>Tippen zum Ändern</Text> : null}
          </Pressable>

          <Card>
            <SectionTitle>Automatisch ausfüllen</SectionTitle>
            <Text style={styles.body}>
              Fotografiere die Vorderseite des Kartons – die Schrift wird auf dem
              Gerät gelesen und Produktlinie, Hersteller, Charakter und Maßstab
              werden daraus abgeleitet. Bereits gefüllte Felder bleiben unangetastet.
            </Text>
            <View style={styles.smartButtons}>
              <Button
                label={smartBusy ? 'Karton wird gelesen …' : 'Karton fotografieren'}
                icon="🔎"
                onPress={smartFillFromPhoto}
                loading={smartBusy}
              />
              <Button
                label="Aus dem Namen ableiten"
                icon="✨"
                variant="secondary"
                onPress={smartFillFromName}
                disabled={smartBusy}
              />
            </View>
            {smartInfo ? (
              <View style={styles.smartInfo}>
                {smartInfo.map((row, index) => (
                  <Text
                    key={index}
                    style={[styles.smartInfoText, index === 0 ? styles.smartInfoHead : null]}
                  >
                    {index === 0 ? row : `• ${row}`}
                  </Text>
                ))}
              </View>
            ) : null}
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
              label="Charakter"
              value={character}
              onChangeText={setCharacter}
              placeholder="z. B. Hatsune Miku"
              autoCapitalize="words"
            />
            <QuickPicks options={QUICK_PICKS.characters} value={character} onPick={setCharacter} />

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
              placeholder="Wird beim Scannen automatisch gefüllt"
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
              label="UVP"
              value={msrp}
              onChangeText={setMsrp}
              placeholder="24,99"
              keyboardType="numeric"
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

            {status === 'owned' || status === 'duplicate' || status === 'sold' ? (
              <>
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
              </>
            ) : null}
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

  imagePicker: { alignItems: 'center', gap: spacing(2) },
  image: { width: '100%', height: 200, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt },
  imageEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    gap: spacing(2),
  },
  imageEmptyIcon: { fontSize: 32 },
  imageEmptyText: { fontSize: 14, color: colors.textDim, fontWeight: '600' },
  imageChange: { fontSize: 12, color: colors.textFaint },

  body: { fontSize: 13, color: colors.textDim, lineHeight: 19 },
  hint: { fontSize: 12, color: colors.textFaint, marginTop: spacing(2) },
  smartButtons: { gap: spacing(2.5), marginTop: spacing(3.5) },
  smartInfo: {
    marginTop: spacing(3.5),
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing(3),
    gap: spacing(1),
  },
  smartInfoText: { fontSize: 13, color: colors.textDim, lineHeight: 19 },
  smartInfoHead: { color: colors.text, fontWeight: '700' },

  quickPickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing(1.5),
    marginTop: -spacing(2),
    marginBottom: spacing(4),
  },

  colorBlock: { marginTop: spacing(2) },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  subSection: { marginTop: spacing(5) },
  spacer: { height: spacing(5) },

  actions: { gap: spacing(2) },
});
