import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card } from '../components/ui';
import { colors, radius, spacing } from '../theme';

type Mode = 'barcode' | 'photo';

const BARCODE_TYPES = [
  'ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'qr',
] as const;

export default function ScanScreen() {
  const navigation = useNavigation();
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<Mode>('barcode');
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  // Verhindert, dass ein einziger Barcode dutzendfach feuert, während die
  // Kamera ihn im Bild behält.
  const lockedRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      lockedRef.current = false;
      setBusy(false);
      return () => {
        lockedRef.current = true;
      };
    }, [])
  );

  const handleBarcode = useCallback(
    (result: BarcodeScanningResult) => {
      if (lockedRef.current) return;
      const value = result.data?.trim();
      if (!value) return;
      lockedRef.current = true;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      navigation.navigate('ScanResult', { mode: 'barcode', value });
    },
    [navigation]
  );

  const handlePhoto = useCallback(async () => {
    if (lockedRef.current || busy) return;
    setBusy(true);
    try {
      const photo = await cameraRef.current?.takePictureAsync({ quality: 0.85 });
      if (!photo?.uri) throw new Error('Kein Bild erhalten');
      lockedRef.current = true;
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      navigation.navigate('ScanResult', { mode: 'photo', uri: photo.uri });
    } catch (error) {
      console.warn('[scan] Aufnahme fehlgeschlagen:', error);
    } finally {
      setBusy(false);
    }
  }, [busy, navigation]);

  if (!permission) {
    return (
      <SafeAreaView style={styles.centered} edges={['top']}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.centered} edges={['top']}>
        <Card style={styles.permissionCard}>
          <Text style={styles.permissionEmoji}>📷</Text>
          <Text style={styles.permissionTitle}>Kamera freigeben</Text>
          <Text style={styles.permissionBody}>
            FigureScan braucht die Kamera, um Barcodes zu lesen und Figuren zu
            fotografieren. Die Bilder bleiben auf deinem Gerät.
          </Text>
          <Button
            label="Zugriff erlauben"
            onPress={() => {
              requestPermission().catch(() => {});
            }}
            style={{ marginTop: spacing(5) }}
          />
          <Button
            label="Stattdessen manuell suchen"
            variant="ghost"
            onPress={() => navigation.navigate('Tabs', { screen: 'Sammlung' })}
            style={{ marginTop: spacing(2) }}
          />
        </Card>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
        onBarcodeScanned={mode === 'barcode' ? handleBarcode : undefined}
      />

      {/* Nur 'top': den unteren Rand deckt bereits die Tab-Leiste ab. */}
      <SafeAreaView style={styles.overlay} edges={['top']} pointerEvents="box-none">
        <View style={styles.topBar} pointerEvents="box-none">
          <View style={styles.modeSwitch}>
            <ModeTab label="Barcode" active={mode === 'barcode'} onPress={() => setMode('barcode')} />
            <ModeTab label="Foto" active={mode === 'photo'} onPress={() => setMode('photo')} />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={torch ? 'Licht ausschalten' : 'Licht einschalten'}
            onPress={() => setTorch((t) => !t)}
            style={[styles.torch, torch ? styles.torchOn : null]}
          >
            <Text style={styles.torchIcon}>{torch ? '🔦' : '💡'}</Text>
          </Pressable>
        </View>

        <View style={styles.reticleWrap} pointerEvents="none">
          <View style={[styles.reticle, mode === 'photo' ? styles.reticlePhoto : null]}>
            <Corner style={styles.cornerTL} />
            <Corner style={styles.cornerTR} />
            <Corner style={styles.cornerBL} />
            <Corner style={styles.cornerBR} />
          </View>
          <Text style={styles.hint}>
            {mode === 'barcode'
              ? 'Barcode auf der Verpackung in den Rahmen halten'
              : 'Figur formatfüllend aufnehmen, ruhiger Hintergrund hilft'}
          </Text>
        </View>

        <View style={styles.bottomBar} pointerEvents="box-none">
          {mode === 'photo' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Foto aufnehmen"
              onPress={handlePhoto}
              disabled={busy}
              style={({ pressed }) => [styles.shutter, pressed ? { opacity: 0.7 } : null]}
            >
              {busy ? (
                <ActivityIndicator color="#04121F" />
              ) : (
                <View style={styles.shutterInner} />
              )}
            </Pressable>
          ) : (
            <View style={styles.scanningPill}>
              <ActivityIndicator color={colors.accent} size="small" />
              <Text style={styles.scanningText}>Suche Barcode …</Text>
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('EditFigure', {})}
            style={styles.manualLink}
          >
            <Text style={styles.manualLinkText}>Ohne Scan anlegen</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

function ModeTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.modeTab, active ? styles.modeTabActive : null]}
    >
      <Text style={[styles.modeTabText, active ? styles.modeTabTextActive : null]}>{label}</Text>
    </Pressable>
  );
}

function Corner({ style }: { style: StyleProp<ViewStyle> }) {
  return <View style={[styles.corner, style]} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  centered: { flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: spacing(5) },
  overlay: { flex: 1, justifyContent: 'space-between' },

  permissionCard: { width: '100%', alignItems: 'center' },
  permissionEmoji: { fontSize: 44, marginBottom: spacing(3) },
  permissionTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  permissionBody: {
    fontSize: 14,
    color: colors.textDim,
    textAlign: 'center',
    marginTop: spacing(2),
    lineHeight: 20,
  },

  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(4),
    paddingTop: spacing(2),
    gap: spacing(3),
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: 'rgba(11,15,20,0.72)',
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  modeTab: { paddingHorizontal: spacing(4), paddingVertical: spacing(2), borderRadius: 999 },
  modeTabActive: { backgroundColor: colors.accent },
  modeTabText: { fontSize: 13, fontWeight: '700', color: colors.textDim },
  modeTabTextActive: { color: '#04121F' },
  torch: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(11,15,20,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  torchOn: { backgroundColor: colors.accent },
  torchIcon: { fontSize: 19 },

  reticleWrap: { alignItems: 'center', gap: spacing(4) },
  reticle: { width: 268, height: 168 },
  reticlePhoto: { width: 268, height: 268 },
  corner: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderColor: colors.accent,
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: radius.md },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: radius.md },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: radius.md },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: radius.md },
  hint: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    paddingHorizontal: spacing(8),
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 6,
  },

  bottomBar: { alignItems: 'center', gap: spacing(3), paddingBottom: spacing(4) },
  shutter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.4)',
  },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.white },
  scanningPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(2.5),
    backgroundColor: 'rgba(11,15,20,0.78)',
    paddingHorizontal: spacing(4),
    paddingVertical: spacing(3),
    borderRadius: 999,
  },
  scanningText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  manualLink: { paddingVertical: spacing(2), paddingHorizontal: spacing(4) },
  manualLinkText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowRadius: 6,
  },
});
