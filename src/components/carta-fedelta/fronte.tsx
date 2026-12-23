import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { tema } from '@/theme';
import { misuraMinimaTesto } from '@/theme/testo';

import { LogoCarta } from './disegni';
import { righeTimbri, spaziaturaNome, type MisureCarta } from './disposizione';
import { Riflesso } from './riflesso';
import { Scritta } from './scritta';
import { numeroCarta } from './testi';
import { Timbro, TimbroNuovo } from './timbro';

/** Il file del logo ha un po' di vuoto attorno: così le forme si allineano ai timbri. */
const RIENTRO_LOGO = { sinistra: 6, alto: 4 };

type Props = {
  misure: MisureCarta;
  nome: string;
  numero: number;
  timbri: number;
  totale: number;
  sconto?: string;
  luce?: SharedValue<number>;
  /** Quanti degli ultimi timbri battono sulla carta, al ritmo di `orologio` (ms). */
  nuovi?: number;
  orologio?: SharedValue<number>;
};

export function Fronte({
  misure,
  nome,
  numero,
  timbri,
  totale,
  sconto,
  luce,
  nuovi = 0,
  orologio,
}: Props) {
  const { scala, margine, logo, timbro, distanza } = misure;
  const carta = tema.cartaFedelta;
  // I nomi restano leggibili anche sulla carta più stretta: non scendono sotto il testo minimo.
  const misuraNome = Math.max(misuraMinimaTesto, misuraMinimaTesto * scala);
  const spazioNome =
    misure.larghezza - 2 * margine.orizzontale - logo.larghezza + RIENTRO_LOGO.sinistra * scala;
  const spaziatura = spaziaturaNome(nome, misuraNome, spazioNome);
  const righe = righeTimbri(totale);
  return (
    <View
      style={{
        width: misure.larghezza,
        height: misure.altezza,
        borderRadius: misure.raggio,
        overflow: 'hidden',
        backgroundColor: tema.colori.oro,
        paddingHorizontal: margine.orizzontale,
        paddingVertical: margine.verticale,
        justifyContent: 'space-between',
      }}
    >
      <Scritta
        stile="titoloXl"
        misura={carta.numeroDiSfondo * scala}
        colore="suOro"
        numberOfLines={1}
        style={{
          position: 'absolute',
          right: -tema.spazio.xxs * scala,
          bottom: -tema.spazio.xl * scala,
          opacity: tema.opacita.numeroDiSfondo,
        }}
      >
        {timbri}
      </Scritta>
      <Riflesso misure={misure} lato="fronte" luce={luce} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View
          style={{
            marginLeft: -RIENTRO_LOGO.sinistra * scala,
            marginTop: -RIENTRO_LOGO.alto * scala,
          }}
        >
          <LogoCarta larghezza={logo.larghezza} altezza={logo.altezza} />
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end', gap: tema.spazio.xxs * scala }}>
          <Scritta
            stile="etichetta"
            misura={misuraNome}
            colore="suOro"
            numberOfLines={2}
            spaziatura={spaziatura}
            style={{ textAlign: 'right' }}
          >
            {nome}
          </Scritta>
          <Scritta
            stile="etichetta"
            misura={misuraNome}
            colore="suOroSecondario"
            numberOfLines={1}
            cifreFisse
            spaziatura={spaziatura}
          >
            {numeroCarta(numero)}
          </Scritta>
        </View>
      </View>
      <View
        style={{
          // Lo spazio di due righe anche quando ce n'è una: la carta non cambia equilibrio.
          minHeight: 2 * timbro + distanza.verticale,
          justifyContent: 'center',
          gap: distanza.verticale,
        }}
      >
        {righe.map((quanti, riga) => (
          <View key={riga} style={{ flexDirection: 'row', gap: distanza.orizzontale }}>
            {Array.from({ length: quanti }, (_, i) => {
              const posto = (riga === 0 ? 0 : (righe[0] ?? 0)) + i;
              const scritta = posto === totale - 1 ? sconto : undefined;
              const battuta = posto - (timbri - nuovi);
              return orologio && battuta >= 0 && posto < timbri ? (
                <TimbroNuovo
                  key={posto}
                  misura={timbro}
                  sconto={scritta}
                  indice={battuta}
                  orologio={orologio}
                />
              ) : (
                <Timbro key={posto} misura={timbro} preso={posto < timbri} sconto={scritta} />
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
