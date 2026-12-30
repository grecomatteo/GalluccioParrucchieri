// Una riga dello storico sotto la carta (schermata 19): servizio, barbiere e giorno, prezzo,
// "Riprenota". Con il testo grande o la finestra strettissima il pulsante va sotto.
import { memo } from 'react';
import { View } from 'react-native';

import { Pillola } from '@/components/pillola';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import type { Appuntamento } from '@/lib/appuntamenti';
import { etichettaRiprenota, quandoTaglio } from '@/lib/carta';
import { nomeIntero } from '@/lib/nome-intero';
import { adessoServer } from '@/lib/orologio';
import { prezzoSeCe } from '@/lib/prezzo';
import { tema } from '@/theme';
import { useInColonna } from '@/theme/scala-sito';

export type PropsRigaTaglio = {
  taglio: Appuntamento;
  fuso: string;
  onRiprenota: (taglio: Appuntamento) => void;
};

/** Sotto questa larghezza "Sfumatura" si spezzerebbe: prezzo e pulsante vanno a capo. */
const larghezzaMinima = tema.misura.avatar * 2;

/** `memo`: scorrendo, o quando la carta si gira, le righe già disegnate restano ferme. */
export const RigaTaglio = memo(function RigaTaglio({ taglio, fuso, onRiprenota }: PropsRigaTaglio) {
  const inColonna = useInColonna();
  const adesso = adessoServer();
  const prezzo = prezzoSeCe(taglio.prezzoCentesimi);
  return (
    <View
      testID={`taglio-${taglio.id}`}
      style={{
        flexDirection: inColonna ? 'column' : 'row',
        alignItems: inColonna ? 'flex-start' : 'center',
        flexWrap: inColonna ? 'nowrap' : 'wrap',
        gap: tema.spazio.s,
        paddingVertical: tema.spazio.s,
        borderBottomWidth: 1,
        borderColor: tema.colori.bordo,
      }}
    >
      <View
        style={
          inColonna
            ? { gap: tema.spazio.xxs }
            : { flexGrow: 1, flexShrink: 1, flexBasis: larghezzaMinima, gap: tema.spazio.xxs }
        }
      >
        <Testo stile="riga">{taglio.servizio.nome}</Testo>
        <Testo stile="secondario" colore="testoSecondario">
          {`${quandoTaglio(taglio.inizio, fuso, adesso)} con ${nomeIntero(taglio.barbiere.nome)}`}
        </Testo>
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          maxWidth: '100%',
          gap: tema.spazio.s,
        }}
      >
        {prezzo ? (
          <Testo stile="titoloS" cifreFisse>
            {prezzo}
          </Testo>
        ) : null}
        <Pillola
          titolo="Riprenota"
          etichetta={etichettaRiprenota(taglio, fuso, adesso)}
          onPress={() => onRiprenota(taglio)}
          testID={`riprenota-${taglio.id}`}
        />
      </View>
    </View>
  );
});

/** Solo la forma: va dentro un `GruppoSkeleton`. */
export function RigaTaglioSkeleton() {
  return <Skeleton altezza={tema.misura.areaToccabileMinima + tema.spazio.s} raggio="riga" />;
}
