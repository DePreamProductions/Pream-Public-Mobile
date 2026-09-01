import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type ScanInput =
  | { mode: 'barcode'; value: string }
  | { mode: 'photo'; uri: string };

export type TabParamList = {
  Scan: undefined;
  Sammlung: undefined;
  Statistik: undefined;
  Einstellungen: undefined;
};

export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;
  ScanResult: ScanInput;
  FigureDetail: { id: number };
  EditFigure: { id?: number; barcode?: string; photoUri?: string };
};

export type ScreenProps<T extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  T
>;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
