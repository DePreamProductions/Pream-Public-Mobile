import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

/**
 * Öffnet Kamera oder Galerie und liefert die URI des gewählten Bildes.
 * `null` bedeutet abgebrochen oder abgelehnt – der Aufrufer soll dann nichts tun.
 */
export async function pickImage(source: 'camera' | 'library'): Promise<string | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Kamera nicht freigegeben',
        'Erlaube den Kamerazugriff in den Systemeinstellungen, um Fotos aufzunehmen.'
      );
      return null;
    }
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Galerie nicht freigegeben',
        'Erlaube den Zugriff auf Fotos in den Systemeinstellungen.'
      );
      return null;
    }
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.85,
    allowsEditing: true,
    aspect: [1, 1],
  };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0].uri;
}

/** Fragt per Dialog, woher das Bild kommen soll. */
export function askImageSource(onPick: (source: 'camera' | 'library') => void): void {
  Alert.alert('Bild hinzufügen', 'Woher soll das Bild kommen?', [
    { text: 'Kamera', onPress: () => onPick('camera') },
    { text: 'Galerie', onPress: () => onPick('library') },
    { text: 'Abbrechen', style: 'cancel' },
  ]);
}
