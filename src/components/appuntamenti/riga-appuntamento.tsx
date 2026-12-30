// Riga di un appuntamento (schermata 14, "Più avanti" e passati): la tessera con mese e numero del
// giorno, "Gio 17:30 · Sfumatura", "con Luigi" e lo stato, la freccia. Tutta la riga si
// tocca e porta al dettaglio; lo screen reader la legge come un pezzo solo.
import { View } from 'react-native';

import { Card } from '@/components/card';
import { Icona } from '@/components/icona';
import { Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import {
  giornoEsteso,
  soloOra,
  statoTesto,
  tesseraData,
  type Appuntamento,
} from '@/lib/appuntamenti';
import { adessoServer } from '@/lib/orologio';
import { tema } from '@/theme';

export type PropsRigaAppuntamento = {
  appuntamento: Appuntamento;
  fuso: string;
  onPress: () => void;
};

export function RigaAppuntamento({ appuntamento: a, fuso, onPress }: PropsRigaAppuntamento) {
  const { giorno, numero, mese } = tesseraData(a.inizio, fuso);
  const ora = soloOra(a.inizio, fuso);
  const adesso = adessoServer();
  const stato = statoTesto(a, adesso) ?? (a.spostato ? 'Spostato' : null);
  const conChi = `con ${a.barbiere.nome}`;
  return (
    <Card
      testID={`appuntamento-${a.id}`}
      onPress={onPress}
      etichetta={[`${giornoEsteso(a.inizio, fuso, adesso)}, ${ora}`, a.servizio.nome, conChi, stato]
        .filter(Boolean)
        .join(', ')}
      forma="riga"
      spazio="stretto"
      style={{ flexDirection: 'row', alignItems: 'center', gap: tema.spazio.m }}
    >
      <View
        testID="tessera-data"
        // eslint-disable-next-line no-restricted-syntax -- la tessera con il giorno, dentro la card
        style={{
          // Minimo e non fisso: con il testo grande la tessera cresce invece di tagliare.
          minWidth: tema.misura.avatar,
          minHeight: tema.misura.avatar,
          paddingHorizontal: tema.spazio.xxs,
          borderRadius: tema.raggio.controllo,
          backgroundColor: tema.colori.superficieAlta,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Testo stile="etichetta">{mese}</Testo>
        <Testo stile="titoloS" cifreFisse>
          {String(numero)}
        </Testo>
      </View>
      <View style={{ flex: 1, gap: tema.spazio.xxs }}>
        <Testo stile="riga">{`${giorno} ${ora} · ${a.servizio.nome}`}</Testo>
        <Testo stile="secondario">
          {conChi}
          {stato ? (
            <Testo stile="secondario" colore="testoSecondario">
              {` · ${stato}`}
            </Testo>
          ) : null}
        </Testo>
      </View>
      <Icona nome="avanti" colore="testoSecondario" decorativa />
    </Card>
  );
}

/** Solo la forma: va dentro un `GruppoSkeleton` che dice cosa si sta caricando. */
export function RigaAppuntamentoSkeleton() {
  return <Skeleton altezza={tema.misura.avatar + tema.spazio.s * 2} raggio="riga" />;
}
