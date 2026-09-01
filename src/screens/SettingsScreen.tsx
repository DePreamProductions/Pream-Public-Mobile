import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Alert, Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card, Row, SectionTitle } from '../components/ui';
import { getDb } from '../db';
import { getStats, type Stats } from '../db/repo';
import { exportBackup, importBackup } from '../lib/backup';
import { seedDemoData } from '../lib/demo';
import { isOcrAvailable } from '../lib/ocr';
import { colors, spacing } from '../theme';

export default function SettingsScreen() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [busy, setBusy] = useState<null | 'export' | 'import' | 'demo' | 'wipe'>(null);

  const load = useCallback(async () => {
    setStats(await getStats());
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const runExport = useCallback(async () => {
    setBusy('export');
    try {
      const { shared, uri } = await exportBackup();
      if (!shared) {
        Alert.alert('Sicherung erstellt', `Die Datei liegt unter:\n${uri}`);
      }
    } catch (error) {
      Alert.alert('Export fehlgeschlagen', error instanceof Error ? error.message : 'Unbekannter Fehler.');
    } finally {
      setBusy(null);
    }
  }, []);

  const runImport = useCallback(async () => {
    setBusy('import');
    try {
      const result = await importBackup();
      if (!result) return;
      Alert.alert(
        'Import abgeschlossen',
        `${result.figuresAdded} neue Figuren, ${result.figuresUpdated} aktualisiert, ` +
          `${result.signaturesAdded} Referenzsignaturen übernommen.`
      );
      load();
    } catch (error) {
      Alert.alert('Import fehlgeschlagen', error instanceof Error ? error.message : 'Unbekannter Fehler.');
    } finally {
      setBusy(null);
    }
  }, [load]);

  const runDemo = useCallback(() => {
    Alert.alert(
      'Beispieldaten laden?',
      'Es werden sechs erfundene Figuren angelegt, damit du die App ausprobieren kannst. Du kannst sie jederzeit löschen.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Laden',
          onPress: async () => {
            setBusy('demo');
            try {
              const created = await seedDemoData();
              Alert.alert('Fertig', `${created} Beispielfiguren angelegt.`);
              load();
            } catch (error) {
              Alert.alert('Fehlgeschlagen', error instanceof Error ? error.message : 'Unbekannter Fehler.');
            } finally {
              setBusy(null);
            }
          },
        },
      ]
    );
  }, [load]);

  const wipe = useCallback(() => {
    Alert.alert(
      'Wirklich alles löschen?',
      'Sämtliche Figuren, Status und Referenzfotos werden entfernt. Mach vorher besser eine Sicherung.',
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Alles löschen',
          style: 'destructive',
          onPress: async () => {
            setBusy('wipe');
            try {
              const db = await getDb();
              await db.execAsync(
                'DELETE FROM signatures; DELETE FROM items; DELETE FROM scans; DELETE FROM figures;'
              );
              load();
            } finally {
              setBusy(null);
            }
          },
        },
      ]
    );
  }, [load]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>Einstellungen</Text>

        <Card>
          <SectionTitle>Datenbestand</SectionTitle>
          <Row label="Figuren im Katalog" value={String(stats?.figures ?? 0)} />
          <Row label="In der Sammlung" value={String(stats?.owned ?? 0)} />
          <Row label="Ohne Status" value={String(stats?.unassigned ?? 0)} />
        </Card>

        <Card>
          <SectionTitle>Sichern & übertragen</SectionTitle>
          <Text style={styles.body}>
            Die Sicherung enthält Katalog, Status und Bildsignaturen als JSON-Datei –
            aber keine Fotos, damit sie klein bleibt. Ein Import ergänzt deine
            Sammlung, statt sie zu überschreiben.
          </Text>
          <View style={styles.buttons}>
            <Button
              label="Sammlung exportieren"
              icon="⬆️"
              onPress={runExport}
              loading={busy === 'export'}
              disabled={busy !== null && busy !== 'export'}
            />
            <Button
              label="Sicherung einspielen"
              icon="⬇️"
              variant="secondary"
              onPress={runImport}
              loading={busy === 'import'}
              disabled={busy !== null && busy !== 'import'}
            />
          </View>
        </Card>

        <Card>
          <SectionTitle>Ausprobieren</SectionTitle>
          <Text style={styles.body}>
            Beispieldaten zeigen dir alle Zustände – vorhanden, doppelt,
            vorbestellt, Wunschliste, aussortiert und „erscheint erst noch".
          </Text>
          <Button
            label="Beispieldaten laden"
            icon="🧪"
            variant="secondary"
            onPress={runDemo}
            loading={busy === 'demo'}
            disabled={busy !== null && busy !== 'demo'}
            style={{ marginTop: spacing(3) }}
          />
        </Card>

        <Card>
          <SectionTitle>Wie die Erkennung arbeitet</SectionTitle>
          <Text style={styles.body}>
            <Text style={styles.bold}>Barcode</Text> identifiziert die
            Verpackung: eindeutig, offline, trifft immer – sobald der Code einmal
            hinterlegt ist.{'\n\n'}
            <Text style={styles.bold}>Foto</Text> ist für ausgepackte Figuren im
            Regal. Die App vergleicht Bildaufbau und Farbverteilung mit deinen
            Referenzfotos, komplett auf dem Gerät. Sie schlägt Kandidaten vor,
            statt eine Figur zu behaupten; jedes bestätigte Foto wird zur neuen
            Referenz.{'\n\n'}
            Deshalb prüft die App bei <Text style={styles.bold}>jedem
            Barcode-Treffer</Text> mit, ob ein ausgepacktes Foto vorliegt – sonst
            erkennst du die Figur später ohne Karton nicht wieder.
          </Text>
        </Card>

        <Card>
          <SectionTitle>Daten automatisch übernehmen</SectionTitle>
          <Text style={styles.body}>
            Im Formular liest <Text style={styles.bold}>„Karton fotografieren"</Text>{' '}
            die Aufschrift der Verpackung und leitet daraus Produktlinie,
            Hersteller, Charakter, Reihe und Maßstab ab – etwa Nendoroid,
            figma, POP UP PARADE, Luminasta oder Noodle Stopper. Die
            dominanten Farben kommen direkt aus dem Foto.{'\n\n'}
            Alles läuft offline. Es gibt keine öffentliche Produktdatenbank für
            Anime-Figuren, deshalb rät die App aus dem, was sie sieht – und
            überschreibt nie ein Feld, das du selbst gefüllt hast.
          </Text>
          <Row
            label="Texterkennung"
            value={isOcrAvailable() ? 'verfügbar' : 'in diesem Build nicht verfügbar'}
            valueColor={isOcrAvailable() ? '#34D399' : colors.textDim}
          />
        </Card>

        <Card>
          <SectionTitle>Datenschutz</SectionTitle>
          <Text style={styles.body}>
            Alles bleibt lokal. Die App hat keine Server-Anbindung, keine Konten
            und keine Analyse. Daten verlassen das Gerät nur, wenn du selbst
            exportierst und teilst.
          </Text>
        </Card>

        <Card>
          <SectionTitle>Gefahrenzone</SectionTitle>
          <Button
            label="Alle Daten löschen"
            variant="danger"
            onPress={wipe}
            loading={busy === 'wipe'}
            disabled={busy !== null && busy !== 'wipe'}
          />
        </Card>

        <Text
          style={styles.footer}
          onPress={() => Linking.openURL('https://expo.dev').catch(() => {})}
        >
          FigureScan · offline Sammlungsverwaltung
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing(4), gap: spacing(4), paddingBottom: spacing(10) },
  title: { fontSize: 28, fontWeight: '800', color: colors.text },
  body: { fontSize: 14, color: colors.textDim, lineHeight: 21 },
  bold: { color: colors.text, fontWeight: '700' },
  buttons: { gap: spacing(2.5), marginTop: spacing(3.5) },
  footer: { fontSize: 12, color: colors.textFaint, textAlign: 'center', marginTop: spacing(2) },
});
