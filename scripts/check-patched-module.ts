/**
 * Prüft, dass der Patch am OCR-Modul in sich stimmig ist.
 *
 * Anlass: Ein Build scheiterte, weil die ML-Kit-Abhängigkeiten für Chinesisch,
 * Devanagari und Koreanisch aus der build.gradle entfernt wurden, der
 * Java-Quelltext sie aber weiterhin importierte. Das fällt sonst erst nach drei
 * Minuten Gradle-Lauf auf – hier in Sekunden.
 *
 * Ausführen mit:  node --experimental-strip-types scripts/check-patched-module.ts
 */
import { readFileSync } from 'node:fs';

const BASE = 'node_modules/@react-native-ml-kit/text-recognition/android';
const GRADLE = `${BASE}/build.gradle`;
const MANIFEST = `${BASE}/src/main/AndroidManifest.xml`;
const JAVA = `${BASE}/src/main/java/com/rnmlkit/textrecognition/TextRecognitionModule.java`;

/** Java-Paket je ML-Kit-Artefakt. */
const ARTIFACT_FOR_SCRIPT: Record<string, string> = {
  latin: 'com.google.mlkit:text-recognition',
  japanese: 'com.google.mlkit:text-recognition-japanese',
  chinese: 'com.google.mlkit:text-recognition-chinese',
  devanagari: 'com.google.mlkit:text-recognition-devanagari',
  korean: 'com.google.mlkit:text-recognition-korean',
};

let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    console.log(`  ok   ${name}${detail ? ` (${detail})` : ''}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` (${detail})` : ''}`);
  }
}

console.log('\nPatch am OCR-Modul');

const gradle = readFileSync(GRADLE, 'utf8');
const manifest = readFileSync(MANIFEST, 'utf8');
const java = readFileSync(JAVA, 'utf8');

// AGP 8 verlangt einen namespace und lehnt das package-Attribut im Manifest ab.
check('build.gradle setzt einen namespace', /namespace\s+['"]/.test(gradle));
check('Manifest trägt kein package-Attribut mehr', !/\bpackage\s*=/.test(manifest));

// Kern der Prüfung: jede importierte Schrift muss auch als Abhängigkeit da sein.
const importedScripts = [
  ...java.matchAll(/import com\.google\.mlkit\.vision\.text\.([a-z]+)\./g),
].map((m) => m[1]);

check('Java importiert mindestens eine Schrift', importedScripts.length > 0,
  importedScripts.join(', '));

for (const script of new Set(importedScripts)) {
  const artifact = ARTIFACT_FOR_SCRIPT[script];
  check(
    `Schrift "${script}" ist als Abhängigkeit deklariert`,
    !!artifact && gradle.includes(artifact),
    artifact ?? 'unbekanntes Paket'
  );
}

// Umgekehrt: nichts mitschleppen, was gar nicht benutzt wird.
for (const [script, artifact] of Object.entries(ARTIFACT_FOR_SCRIPT)) {
  if (script === 'latin') continue; // Basispaket, wird immer gebraucht
  const declared = gradle.includes(artifact);
  const used = importedScripts.includes(script);
  if (declared && !used) {
    check(`Schrift "${script}" wird deklariert, aber nicht benutzt`, false, artifact);
  }
}

// Auch der Rumpf darf die entfernten Klassen nicht mehr nennen.
for (const [script] of Object.entries(ARTIFACT_FOR_SCRIPT)) {
  if (importedScripts.includes(script)) continue;
  const className = `${script.charAt(0).toUpperCase()}${script.slice(1)}TextRecognizerOptions`;
  check(
    `keine Verwendung von ${className} ohne Import`,
    !new RegExp(`new\\s+${className}`).test(java)
  );
}

console.log(failed === 0 ? '\nPatch ist stimmig\n' : `\n${failed} Problem(e)\n`);
process.exit(failed === 0 ? 0 : 1);
