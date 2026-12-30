// Una riga dello storico sotto la carta (schermata 19): servizio, barbiere e giorno, prezzo,
// "Riprenota". Con il testo grande o la finestra strettissima il pulsante va sotto.
import { memo } from 'react';
import { View } from 'react-native';

import { Pillola } from '@/components/pillola';
import { Riga } from '@/components/riga';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import type { Appuntamento } from '@/lib/appuntamenti';
import { etichettaRiprenota, quandoTaglio } from '@/lib/carta';
import { nomeIntero } from '@/lib/nome-intero';
import { adessoServer } from '@/lib/orologio';
import { prezzoSeCe } from '@/lib/prezzo';
import { tema } from '@/theme';
import { useFinestraPiccola, useInColonna } from '@/theme/scala-sito';

export type PropsRigaTaglio = {
  taglio: Appuntamento;
  fuso: string;
  onRiprenota: (taglio: Appuntamento) => void;
};

/** `memo`: scorrendo, o quando la carta si gira, le righe già disegnate restano ferme. */
export const RigaTaglio = memo(function RigaTaglio({ taglio, fuso, onRiprenota }: PropsRigaTaglio) {
  const testoGrande = useInColonna();
  // Su un telefono piccolo, accanto a prezzo e pulsante "Sfumatura" si spezzerebbe.
  const sotto = useFinestraPiccola() || testoGrande;
  const adesso = adessoServer();
  const prezzo = prezzoSeCe(taglio.prezzoCentesimi);
  const quando = `${quandoTaglio(taglio.inizio, fuso, adesso)} con ${nomeIntero(taglio.barbiere.nome)}`;
  return (
    <Riga
      testID={`taglio-${taglio.id}`}
      etichetta={[taglio.servizio.nome, quando, prezzo].filter(Boolean).join(', ')}
      comandoSotto={sotto}
      comando={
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
      }
    >
      <Testo stile="riga">{taglio.servizio.nome}</Testo>
      <Testo stile="secondario">{quando}</Testo>
    </Riga>
  );
});

/** Solo la forma: va dentro un `GruppoSkeleton`. */
export function RigaTaglioSkeleton() {
  return <Skeleton altezza={tema.misura.areaToccabileMinima + tema.spazio.s} raggio="riga" />;
}
