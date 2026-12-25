// L'inquadratura che legge il QR della carta (app per iPhone, iPad e Android). Chi la usa la smonta
// quando la schermata non è in vista o dopo una lettura: così la fotocamera si spegne davvero.
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Skeleton } from '@/components/skeleton';
import { tema } from '@/theme';

import type { PropsLettore } from './lettore';
import { RichiestaFotocamera } from './richiesta-fotocamera';

export const conFotocamera = true;

/** Il lato dell'inquadratura: abbastanza per mirare, senza nascondere il campo del codice. */
const lato = 320;
const soloQr = { barcodeTypes: ['qr' as const] };

export function Lettore({ onLetto }: PropsLettore) {
  const [permesso, chiedi, rileggi] = useCameraPermissions();
  const [guasta, setGuasta] = useState(false);

  // Di ritorno dalle impostazioni del telefono il permesso può essere cambiato.
  useEffect(() => {
    const iscrizione = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') void rileggi().catch(() => undefined);
    });
    return () => iscrizione.remove();
  }, [rileggi]);

  if (guasta) {
    return <AvvisoInLinea>La fotocamera non si apre. Scrivi il codice qui sotto.</AvvisoInLinea>;
  }
  if (permesso && !permesso.granted) {
    return (
      <RichiestaFotocamera
        negata={!permesso.canAskAgain}
        onChiedi={() => void chiedi().catch(() => setGuasta(true))}
      />
    );
  }
  return (
    <View style={{ width: '100%', maxWidth: lato, aspectRatio: 1, alignSelf: 'center' }}>
      {permesso ? (
        <View
          accessible
          accessibilityLabel="Inquadra il QR sul retro della carta del cliente"
          style={{ flex: 1, borderRadius: tema.raggio.card, overflow: 'hidden' }}
        >
          <CameraView
            testID="inquadratura"
            facing="back"
            barcodeScannerSettings={soloQr}
            onBarcodeScanned={(r: BarcodeScanningResult) => onLetto(r.data)}
            onMountError={() => setGuasta(true)}
            style={StyleSheet.absoluteFill}
          />
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              margin: tema.spazio.xl,
              borderRadius: tema.raggio.card,
              borderWidth: 2,
              borderColor: tema.colori.oro,
            }}
          />
        </View>
      ) : (
        <Skeleton altezza={lato} raggio="card" />
      )}
    </View>
  );
}
