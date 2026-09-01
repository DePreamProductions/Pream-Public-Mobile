import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PHOTO_KIND_META, type PhotoKind } from '../db/types';
import { colors, radius, spacing } from '../theme';

export interface TrayPhoto {
  /** Stabiler Schlüssel – bei bestehenden Fotos "sig:<id>", sonst "new:<n>". */
  key: string;
  uri: string;
  kind: PhotoKind;
  /** Gesetzt, wenn das Foto bereits in der Datenbank liegt. */
  signatureId?: number;
}

/**
 * Galerie der Referenzbilder einer Figur.
 *
 * Mehrere Aufnahmen aus verschiedenen Winkeln sind der wirksamste Hebel für die
 * Wiedererkennung – eine einzelne Frontalaufnahme trägt nicht weit. Das
 * Hauptbild ist zugleich das, was in der Sammlungsliste erscheint.
 */
export function PhotoTray({
  photos,
  primaryKey,
  onPressPhoto,
}: {
  photos: TrayPhoto[];
  primaryKey: string | null;
  onPressPhoto: (photo: TrayPhoto) => void;
}) {
  if (!photos.length) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyIcon}>🖼️</Text>
        <Text style={styles.emptyText}>
          Noch keine Bilder. Mehrere Aufnahmen aus verschiedenen Winkeln
          verbessern die Wiedererkennung deutlich.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.grid}>
      {photos.map((photo) => {
        const isPrimary = photo.key === primaryKey;
        const meta = PHOTO_KIND_META[photo.kind];
        return (
          <Pressable
            key={photo.key}
            accessibilityRole="button"
            accessibilityLabel={`${meta.label}${isPrimary ? ', Hauptbild' : ''}`}
            onPress={() => onPressPhoto(photo)}
            style={({ pressed }) => [
              styles.item,
              isPrimary ? styles.itemPrimary : null,
              pressed ? { opacity: 0.75 } : null,
            ]}
          >
            <Image source={{ uri: photo.uri }} style={styles.image} contentFit="cover" />
            <View style={[styles.kindDot, { backgroundColor: meta.color }]} />
            {isPrimary ? (
              <View style={styles.primaryBadge}>
                <Text style={styles.primaryBadgeText}>★ Haupt</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    gap: spacing(2),
    paddingVertical: spacing(5),
    paddingHorizontal: spacing(4),
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  emptyIcon: { fontSize: 28 },
  emptyText: {
    fontSize: 13,
    color: colors.textDim,
    textAlign: 'center',
    lineHeight: 19,
  },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing(2) },
  item: {
    width: 92,
    height: 92,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  itemPrimary: { borderColor: colors.accent },
  image: { width: '100%', height: '100%', backgroundColor: colors.surfaceAlt },
  kindDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.45)',
  },
  primaryBadge: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.accent,
    paddingVertical: 2,
    alignItems: 'center',
  },
  primaryBadgeText: { fontSize: 10, fontWeight: '800', color: '#04121F' },
});
