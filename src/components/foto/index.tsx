// Una foto del salone (lavori e prodotti) nel suo riquadro: la misura giusta dal server, il fondo
// `superficie-alta` mentre arriva, un'icona se non si carica. Il riquadro è già grande com'è: quando
// la foto arriva niente si sposta. Lo screen reader la salta: la descrive chi la mostra.
import { focusManager, onlineManager } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icona } from '@/components/icona';
import { urlFoto } from '@/lib/salone/foto';
import { tema } from '@/theme';

export type PropsFoto = {
  /** Il percorso nel bucket, o l'indirizzo locale di una foto appena scelta (`locale`). */
  percorso: string;
  locale?: boolean;
  /** Non ancora da scaricare (è fuori dallo schermo): solo il fondo, della misura giusta. */
  rimandata?: boolean;
  /** Quanto è largo il riquadro, in punti: decide la misura chiesta al server. */
  larghezza: number;
  /** Larghezza diviso altezza del riquadro; quello che avanza della foto si taglia al centro. */
  proporzione?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Dopo quanto si riprova una foto non arrivata; poi solo quando torna la rete o si riapre l'app. */
const attese = [5, 20, 60, 180];

type Rotta = { percorso: string; volte: number; ferma: boolean };

/**
 * La foto che non si è caricata. Senza un nuovo tentativo l'icona resterebbe per sempre in una
 * schermata sempre montata come la Home, anche con la rete tornata.
 */
function useFotoRotta(percorso: string) {
  // Con il percorso: in una lista riciclata la foto dopo riparte da capo.
  const [rotta, setRotta] = useState<Rotta | null>(null);
  const sua = rotta?.percorso === percorso ? rotta : null;
  const volte = sua?.volte ?? 0;
  const ferma = sua?.ferma ?? false;
  useEffect(() => {
    if (!ferma) return;
    const riprova = () => setRotta((r) => r && { ...r, ferma: false });
    const seSi = (si: boolean) => {
      if (si) riprova();
    };
    const attesa = attese[volte - 1];
    const timer = attesa === undefined ? undefined : setTimeout(riprova, attesa * 1000);
    const smettiRete = onlineManager.subscribe(seSi);
    const smettiPrimoPiano = focusManager.subscribe(seSi);
    return () => {
      clearTimeout(timer);
      smettiRete();
      smettiPrimoPiano();
    };
  }, [ferma, volte]);
  return { ferma, nonArrivata: () => setRotta({ percorso, volte: volte + 1, ferma: true }) };
}

export function Foto({
  percorso,
  locale = false,
  rimandata = false,
  larghezza,
  proporzione = 1,
  style,
  testID,
}: PropsFoto) {
  const { ferma, nonArrivata } = useFotoRotta(percorso);
  const uri = locale
    ? percorso
    : urlFoto(percorso, PixelRatio.getPixelSizeForLayoutSize(larghezza), { proporzione });
  return (
    <View
      testID={testID}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        {
          width: '100%',
          aspectRatio: proporzione,
          backgroundColor: tema.colori.superficieAlta,
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {rimandata ? null : uri === null || ferma ? (
        <Icona nome="immagine" colore="testoTenue" decorativa />
      ) : (
        <Image
          testID="foto-immagine"
          source={{ uri }}
          recyclingKey={percorso}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={tema.movimento.rapido}
          onError={nonArrivata}
          accessible={false}
        />
      )}
    </View>
  );
}
