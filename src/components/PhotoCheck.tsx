import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PhotoCounts } from '../db/repo';
import { PHOTO_KIND_META, type PhotoKind } from '../db/types';
import { parseColors } from '../lib/colors';
import { colors, radius, spacing } from '../theme';
import { Button, SectionTitle } from './ui';

/** Eine Quelle für die Farbe je Foto-Art – siehe PHOTO_KIND_META. */
const kindColor = (kind: PhotoKind) => PHOTO_KIND_META[kind].color;

export function PhotoKindBadge({ kind }: { kind: PhotoKind }) {
  const tint = kindColor(kind);
  return (
    <View style={[styles.kindBadge, { borderColor: tint, backgroundColor: `${tint}1F` }]}>
      <Text style={[styles.kindBadgeText, { color: tint }]}>
        {PHOTO_KIND_META[kind].short}
      </Text>
    </View>
  );
}

/** Farbfelder für die dominanten Farben einer Figur. */
export function ColorSwatches({
  raw,
  compact,
}: {
  raw: string | null | undefined;
  compact?: boolean;
}) {
  const parsed = parseColors(raw);
  if (!parsed.length) return null;
  return (
    <View style={styles.swatchRow}>
      {parsed.map((color, index) => (
        <View key={`${color.hex}-${index}`} style={styles.swatch}>
          <View
            style={[
              styles.swatchDot,
              compact ? styles.swatchDotSmall : null,
              { backgroundColor: color.hex },
            ]}
          />
          {!compact ? <Text style={styles.swatchLabel}>{color.name}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/**
 * Zeigt, ob zu einer Figur ausgepackte Referenzfotos vorliegen.
 *
 * Der praktische Kern: ein Barcode identifiziert nur die Verpackung. Steht die
 * Figur später ohne Karton im Regal, hilft der Barcode nicht mehr weiter –
 * dafür braucht es ein ausgepacktes Foto. Fehlt es, wird hier dazu aufgefordert.
 */
export function PhotoCheckCard({
  counts,
  photos,
  onAddLoose,
  onAddBoxed,
  busy,
}: {
  counts: PhotoCounts;
  photos: { id: number; photo_uri: string | null; kind: PhotoKind }[];
  onAddLoose: () => void;
  onAddBoxed: () => void;
  busy?: boolean;
}) {
  const hasLoose = counts.loose > 0;

  return (
    <View style={[styles.card, hasLoose ? styles.cardOk : styles.cardWarn]}>
      <View style={styles.header}>
        <Text style={styles.headerEmoji}>{hasLoose ? '🖼️' : '📸'}</Text>
        <View style={styles.headerText}>
          <Text style={[styles.headerTitle, { color: hasLoose ? '#34D399' : '#FBBF24' }]}>
            {hasLoose
              ? `${counts.loose} ausgepacktes ${counts.loose === 1 ? 'Foto' : 'Fotos'} hinterlegt`
              : 'Kein ausgepacktes Foto hinterlegt'}
          </Text>
          <Text style={styles.headerBody}>
            {hasLoose
              ? 'Diese Figur wird auch ohne Verpackung per Foto wiedererkannt.'
              : 'Ohne Karton lässt sich diese Figur noch nicht per Foto erkennen. Ein Bild jetzt aufnehmen genügt.'}
          </Text>
        </View>
      </View>

      <View style={styles.countRow}>
        <Count label="Ausgepackt" value={counts.loose} tint={kindColor('loose')} />
        <Count label="Verpackung" value={counts.boxed} tint={kindColor('boxed')} />
        {counts.unknown > 0 ? (
          <Count label="Unklar" value={counts.unknown} tint={kindColor('unknown')} />
        ) : null}
      </View>

      {photos.length > 0 ? (
        <>
          <SectionTitle style={{ marginTop: spacing(4), marginBottom: spacing(2) }}>
            Referenzfotos
          </SectionTitle>
          <View style={styles.strip}>
            {photos.slice(0, 8).map((photo) => (
              <View key={photo.id} style={styles.stripItem}>
                {photo.photo_uri ? (
                  <Image source={{ uri: photo.photo_uri }} style={styles.thumb} contentFit="cover" />
                ) : (
                  <View style={[styles.thumb, styles.thumbEmpty]} />
                )}
                <View
                  style={[
                    styles.stripDot,
                    { backgroundColor: kindColor(photo.kind) },
                  ]}
                />
              </View>
            ))}
          </View>
        </>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={hasLoose ? 'Weiteres ausgepacktes Foto' : 'Ausgepacktes Foto aufnehmen'}
          icon="📷"
          variant={hasLoose ? 'secondary' : 'primary'}
          onPress={onAddLoose}
          loading={busy}
        />
        <Button
          label="Foto der Verpackung"
          icon="📦"
          variant="secondary"
          onPress={onAddBoxed}
          disabled={busy}
        />
      </View>
    </View>
  );
}

function Count({ label, value, tint }: { label: string; value: number; tint: string }) {
  return (
    <View style={styles.count}>
      <Text style={[styles.countValue, { color: tint }]}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

/** Auswahl der Foto-Art beim Hinzufügen. */
export function PhotoKindPicker({
  value,
  onChange,
}: {
  value: PhotoKind;
  onChange: (kind: PhotoKind) => void;
}) {
  return (
    <View style={styles.pickerRow}>
      {(['loose', 'boxed', 'unknown'] as PhotoKind[]).map((kind) => {
        const active = value === kind;
        const tint = kindColor(kind);
        return (
          <Pressable
            key={kind}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(kind)}
            style={({ pressed }) => [
              styles.pickerChip,
              {
                borderColor: active ? tint : colors.border,
                backgroundColor: active ? `${tint}22` : colors.surfaceAlt,
              },
              pressed ? { opacity: 0.75 } : null,
            ]}
          >
            <Text style={[styles.pickerText, { color: active ? tint : colors.textDim }]}>
              {PHOTO_KIND_META[kind].label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing(4),
  },
  cardOk: { borderColor: '#34D39955' },
  cardWarn: { borderColor: '#FBBF2477' },

  header: { flexDirection: 'row', gap: spacing(3) },
  headerEmoji: { fontSize: 26 },
  headerText: { flex: 1, gap: spacing(1.5) },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  headerBody: { fontSize: 13, color: colors.textDim, lineHeight: 19 },

  countRow: { flexDirection: 'row', gap: spacing(6), marginTop: spacing(4) },
  count: { gap: 2 },
  countValue: { fontSize: 22, fontWeight: '800' },
  countLabel: { fontSize: 11, color: colors.textFaint, fontWeight: '600' },

  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  stripItem: { width: 62, height: 62 },
  thumb: { width: 62, height: 62, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  thumbEmpty: { borderWidth: 1, borderColor: colors.border },
  stripDot: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.surface,
  },

  actions: { gap: spacing(2.5), marginTop: spacing(4) },

  kindBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing(2),
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  kindBadgeText: { fontSize: 11, fontWeight: '700' },

  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(3), alignItems: 'center' },
  swatch: { flexDirection: 'row', alignItems: 'center', gap: spacing(1.5) },
  swatchDot: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  swatchDotSmall: { width: 13, height: 13, borderRadius: 4 },
  swatchLabel: { fontSize: 12, color: colors.textDim, fontWeight: '600' },

  pickerRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  pickerChip: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2),
  },
  pickerText: { fontSize: 13, fontWeight: '700' },
});
