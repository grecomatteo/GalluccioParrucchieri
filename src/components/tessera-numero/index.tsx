// Tessera numero (DESIGN.md): il numero grande, cosa conta e sotto il confronto con il periodo
// prima. Una sola in oro per schermata.
import { View } from 'react-native';

import { Testo } from '@/components/testo';
import { testoNumero } from '@/lib/gestionale';
import { tema } from '@/theme';

export type PropsTesseraNumero = {
  valore: number;
  nome: string;
  /** Le righe piccole: confronto ("12 in più") e dettaglio ("2 su 14"). */
  righe: readonly (string | null)[];
  oro?: boolean;
  testID?: string;
};

export function TesseraNumero({ valore, nome, righe, oro = false, testID }: PropsTesseraNumero) {
  const scritte = righe.filter((r): r is string => r !== null);
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={[`${testoNumero(valore)} ${nome.toLowerCase()}`, ...scritte].join(', ')}
      style={{
        // Riempie la sua cella, così due tessere affiancate sono alte uguali. La larghezza la dà la
        // cella: con `flex: 1` qui, una sotto l'altra, si dividevano l'altezza a metà e la più piena
        // tagliava l'ultima riga.
        flexGrow: 1,
        gap: tema.spazio.xxs,
        padding: tema.spazio.m,
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: oro ? tema.colori.oro : tema.colori.bordo,
        backgroundColor: oro ? tema.colori.oro : tema.colori.superficie,
      }}
    >
      <Testo stile="titoloM" colore={oro ? 'suOro' : 'testo'} cifreFisse>
        {testoNumero(valore)}
      </Testo>
      <Testo stile="nomeInFila" colore={oro ? 'suOro' : 'testo'}>
        {nome}
      </Testo>
      {scritte.map((riga) => (
        <Testo key={riga} stile="secondario" colore={oro ? 'suOroSecondario' : 'testoSecondario'}>
          {riga}
        </Testo>
      ))}
    </View>
  );
}
