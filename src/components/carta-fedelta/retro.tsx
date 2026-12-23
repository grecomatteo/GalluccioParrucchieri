import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { tema } from '@/theme';
import { misuraMinimaTesto } from '@/theme/testo';

import type { MisureCarta } from './disposizione';
import { Riflesso } from './riflesso';
import { Scritta } from './scritta';
import { fraseSconto, testoSconto } from './testi';

type Props = {
  misure: MisureCarta;
  mancano: number;
  premio: { sconto: number; testo: string } | null;
  /** C'è il QR accanto: le scritte tengono la larghezza che resta. */
  conQr: boolean;
  luce?: SharedValue<number>;
};

/** Sotto queste larghezze la frase non sta sulla carta: si legge sotto, in testo normale. */
const LARGA_PER_LA_FRASE = 220;
const LARGA_PER_LA_FRASE_CON_QR = 300;
/** Larghezza di "-20%" nel font dei titoli, in misure del font. */
const LARGHEZZA_SCONTO = 2.4;

export function Retro({ misure, mancano, premio, conQr, luce }: Props) {
  const { scala, margine, larghezza } = misure;
  const carta = tema.cartaFedelta;
  const piccola = Math.max(misuraMinimaTesto, misuraMinimaTesto * scala);
  const libera = conQr ? misure.accantoAlQr : larghezza - 2 * margine.orizzontale;
  const conFrase = larghezza >= (conQr ? LARGA_PER_LA_FRASE_CON_QR : LARGA_PER_LA_FRASE);
  const pronto = mancano === 0;

  const frase = premio && conFrase && (
    <Scritta
      stile="secondario"
      misura={Math.max(misuraMinimaTesto, carta.retroTesto * scala)}
      numberOfLines={5}
    >
      {pronto ? testoSconto(premio.testo) : fraseSconto(premio)}
    </Scritta>
  );
  return (
    <View
      style={{
        width: larghezza,
        height: misure.altezza,
        borderRadius: misure.raggio,
        overflow: 'hidden',
        backgroundColor: tema.colori.sfondoProfondo,
        justifyContent: 'center',
      }}
    >
      <Riflesso misure={misure} lato="retro" luce={luce} />
      <View
        // Il filo sta sopra il riflesso e non ruba spazio al contenuto.
        style={{
          pointerEvents: 'none',
          position: 'absolute',
          inset: 0,
          borderRadius: misure.raggio,
          borderWidth: 1,
          borderColor: tema.colori.oro,
        }}
      />
      <View
        style={{
          marginHorizontal: margine.orizzontale,
          width: libera,
          flexDirection: pronto ? 'column' : 'row',
          alignItems: pronto ? 'flex-start' : 'center',
          gap: (pronto ? tema.spazio.xxs : tema.spazio.m) * scala,
        }}
      >
        {pronto ? (
          <>
            <Scritta stile="etichetta" misura={piccola} colore="testo">
              Sconto pronto
            </Scritta>
            {premio && (
              <Scritta
                stile="titoloM"
                misura={Math.min(carta.retroSconto * scala, libera / LARGHEZZA_SCONTO)}
                colore="oro"
                numberOfLines={1}
              >
                {`-${premio.sconto}%`}
              </Scritta>
            )}
            {frase}
          </>
        ) : (
          <>
            <Scritta stile="titoloXl" misura={carta.retroNumero * scala} colore="oro">
              {mancano}
            </Scritta>
            <View style={{ flex: 1, gap: tema.spazio.xs * scala }}>
              <Scritta stile="etichetta" misura={piccola} colore="testo">
                {mancano === 1 ? 'Timbro allo sconto' : 'Timbri allo sconto'}
              </Scritta>
              {frase}
            </View>
          </>
        )}
      </View>
    </View>
  );
}
