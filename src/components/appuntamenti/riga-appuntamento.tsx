// Riga di un appuntamento (schermata 14, "Più avanti" e passati): la tessera con mese e numero del
// giorno, "Gio 17:30 · Sfumatura", "con Luigi" e lo stato, la freccia. Tutta la riga si
// tocca e porta al dettaglio; lo screen reader la legge come un pezzo solo.
import { Pressable, View } from 'react-native';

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
    <Pressable
      testID={`appuntamento-${a.id}`}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[
        `${giornoEsteso(a.inizio, fuso, adesso)}, ${ora}`,
        a.servizio.nome,
        conChi,
        stato,
      ]
        .filter(Boolean)
        .join(', ')}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: tema.spazio.m,
        padding: tema.spazio.s,
        borderRadius: tema.raggio.riga,
        borderWidth: 1,
        borderColor: tema.colori.bordo,
        backgroundColor: tema.colori.superficie,
        opacity: pressed ? tema.opacita.premuto : 1,
      })}
    >
      <View
        testID="tessera-data"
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
    </Pressable>
  );
}

/** Solo la forma: va dentro un `GruppoSkeleton` che dice cosa si sta caricando. */
export function RigaAppuntamentoSkeleton() {
  return <Skeleton altezza={tema.misura.avatar + tema.spazio.s * 2} raggio="riga" />;
}
