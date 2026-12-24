// La carta fedeltà, ferma: fronte oro con i timbri, retro nero con lo sconto (DESIGN.md).
// È un disegno che scala con la sua larghezza; lo screen reader ne legge una frase sola.
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { misureCarta } from './disposizione';
import { Fronte } from './fronte';
import { Retro } from './retro';
import { etichettaCarta, timbriMancanti } from './testi';

export type PropsCartaFedelta = {
  /** Larghezza in punti: 350 sul telefono, fino a 420 su schermo largo. */
  larghezza: number;
  nome: string;
  numero: number;
  /** Timbri sulla carta. Con uno sconto pronto la carta è piena: chi la usa passa `totale`. */
  timbri: number;
  /** Timbri per lo sconto, dal database (4–12). */
  totale: number;
  /** Lo sconto promesso; `null` se non si conosce. */
  premio: { sconto: number; testo: string } | null;
  lato: 'fronte' | 'retro';
  /**
   * A carta piena, a destra sul retro: il QR, di lato `misureCarta(larghezza).qr`. Dove quella
   * misura è `null` il QR non ci sta e va messo sotto la carta.
   */
  retro?: ReactNode;
};

export function CartaFedelta({
  larghezza,
  nome,
  numero,
  timbri,
  totale,
  premio,
  lato,
  retro,
}: PropsCartaFedelta) {
  const misure = misureCarta(larghezza);
  const presi = Math.min(Math.max(timbri, 0), totale);
  const mancano = timbriMancanti(presi, totale);
  const conQr = lato === 'retro' && mancano === 0 && retro != null && misure.qr !== null;
  return (
    <View testID="carta-fedelta" style={{ width: misure.larghezza, height: misure.altezza }}>
      <View accessible accessibilityRole="image" accessibilityLabel={etichettaCarta(presi, totale)}>
        <View
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {lato === 'fronte' ? (
            <Fronte
              misure={misure}
              nome={nome}
              numero={numero}
              timbri={presi}
              totale={totale}
              sconto={premio ? `-${premio.sconto}%` : undefined}
            />
          ) : (
            <Retro misure={misure} mancano={mancano} premio={premio} conQr={conQr} />
          )}
        </View>
      </View>
      {conQr && (
        <View
          style={{
            position: 'absolute',
            right: misure.margine.orizzontale,
            top: 0,
            bottom: 0,
            justifyContent: 'center',
          }}
        >
          {retro}
        </View>
      )}
    </View>
  );
}
