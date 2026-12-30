// Passo 1 (schermata 10): "Cosa facciamo?". I servizi attivi del salone in una scelta sola, con
// durata e prezzo; "Continua · 22 €" si accende quando ne è scelto uno. Un servizio per cui il
// cliente ha già un appuntamento futuro lo dice ("Ne hai già uno: Gio 10 · 17:30") e non porta al
// passo 2: il server lo rifiuterebbe (`gia_prenotato`).
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { RigaSelezionabile, RigaSelezionabileSkeleton } from '@/components/riga-selezionabile';
import { GruppoSkeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { TestoVivo } from '@/components/testo/vivo';
import {
  giornoNumeroEOra,
  prenotatiPerServizio,
  useMieiAppuntamenti,
  type Appuntamento,
} from '@/lib/appuntamenti';
import { adessoServer } from '@/lib/orologio';
import { useBarbieriServizi, useRegole, useServizi, type Servizio } from '@/lib/prenotazione';
import { prezzoDiListino } from '@/lib/prezzo';
import { tema } from '@/theme';

import { SchermataPasso } from './schermata-passo';

export type PropsPassoServizio = {
  /** Servizio già scelto (tornando indietro dal passo 2): resta selezionato se esiste ancora. */
  iniziale?: string | null;
  onContinua: (servizio: string) => void;
  onIndietro: () => void;
  /** Prima dei servizi: con chi, se il barbiere è già scelto. */
  sopra?: ReactNode;
  /** "Vedi l'appuntamento" dal pannello "Ne hai già uno". */
  onVediAppuntamento: (id: string) => void;
};

const righeSkeleton = 4;

export function PassoServizio({
  iniziale,
  onContinua,
  onIndietro,
  onVediAppuntamento,
  sopra,
}: PropsPassoServizio) {
  const servizi = useServizi();
  const barbieriServizi = useBarbieriServizi();
  const regole = useRegole();
  // Se gli appuntamenti non si leggono i servizi restano sceglibili: il server controlla comunque.
  const miei = useMieiAppuntamenti();
  const [scelto, setScelto] = useState<string | null>(iniziale ?? null);
  const [giaPrenotato, setGiaPrenotato] = useState<{
    id: string;
    servizio: string;
    quando: string;
  } | null>(null);

  // Un servizio che nessun barbiere attivo fa non ha orari: non si mostra.
  const prenotabili = (servizi.data ?? []).filter(
    (s) => barbieriServizi.data === undefined || (barbieriServizi.data.get(s.id)?.size ?? 0) > 0,
  );
  const prenotati = prenotatiPerServizio(miei.data ?? [], adessoServer());
  const servizio = prenotabili.find((s) => s.id === scelto && !prenotati.has(s.id)) ?? null;
  const fuso = regole.data?.fuso;

  const caricamento = servizi.isPending || barbieriServizi.isPending;
  // Una rilettura fallita lascia l'elenco che c'è: l'errore solo se manca.
  const errore =
    (servizi.isError && !servizi.data) || (barbieriServizi.isError && !barbieriServizi.data);

  const prezzo = servizio ? prezzoDiListino(servizio.prezzoCentesimi) : undefined;
  const piede = (
    <Pulsante
      titolo={prezzo ? `Continua · ${prezzo}` : 'Continua'}
      onPress={() => servizio && onContinua(servizio.id)}
      disattivato={servizio === null}
      testID="continua"
    />
  );

  return (
    <SchermataPasso passo={1} titolo="Cosa facciamo?" onIndietro={onIndietro} piede={piede}>
      {sopra}
      {errore ? (
        <ErroreSezione
          onRiprova={() => {
            void servizi.refetch();
            void barbieriServizi.refetch();
          }}
        />
      ) : caricamento ? (
        <GruppoSkeleton etichetta="Caricamento dei servizi" style={{ gap: tema.spazio.s }}>
          {Array.from({ length: righeSkeleton }, (_, i) => (
            <RigaSelezionabileSkeleton key={i} />
          ))}
        </GruppoSkeleton>
      ) : prenotabili.length === 0 ? (
        <TestoVivo colore="testoSecondario">
          Al momento non ci sono servizi da prenotare. Chiama o scrivi al salone.
        </TestoVivo>
      ) : (
        <GruppoScelte nome="Servizio" style={{ gap: tema.spazio.s }}>
          {prenotabili.map((s) => (
            <RigaServizio
              key={s.id}
              servizio={s}
              gia={prenotati.get(s.id)}
              fuso={fuso}
              selezionata={s.id === servizio?.id}
              onScegli={() => setScelto(s.id)}
              onGia={(quando, id) => setGiaPrenotato({ id, servizio: s.nome, quando })}
            />
          ))}
        </GruppoScelte>
      )}
      <PannelloDalBasso
        visibile={giaPrenotato !== null}
        onChiudi={() => setGiaPrenotato(null)}
        titolo="Ne hai già uno"
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">
            {giaPrenotato
              ? `Hai già un appuntamento per ${giaPrenotato.servizio}${giaPrenotato.quando ? `: ${giaPrenotato.quando}` : ''}. Per cambiare giorno o ora puoi spostarlo. Quando sarà passato potrai prenotarne un altro.`
              : ''}
          </Testo>
          <Pulsante
            titolo="Vedi l’appuntamento"
            onPress={() => {
              const id = giaPrenotato?.id;
              setGiaPrenotato(null);
              if (id) onVediAppuntamento(id);
            }}
            testID="vedi-appuntamento"
          />
          <Pulsante
            titolo="Ho capito"
            variante="secondario"
            onPress={() => setGiaPrenotato(null)}
          />
        </View>
      </PannelloDalBasso>
    </SchermataPasso>
  );
}

function RigaServizio({
  servizio,
  gia,
  fuso,
  selezionata,
  onScegli,
  onGia,
}: {
  servizio: Servizio;
  gia: Appuntamento | undefined;
  fuso: string | undefined;
  selezionata: boolean;
  onScegli: () => void;
  onGia: (quando: string, id: string) => void;
}) {
  // Senza il fuso del salone (regole non ancora lette) non si scrive un'ora che potrebbe sbagliare.
  const quando = gia && fuso ? giornoNumeroEOra(gia.inizio, fuso, adessoServer()) : null;
  const nota = gia ? (quando ? `Ne hai già uno: ${quando}` : 'Ne hai già uno') : undefined;
  return (
    <RigaSelezionabile
      titolo={servizio.nome}
      dettaglio={`${servizio.durataMinuti} min`}
      sottotitolo={servizio.descrizione || undefined}
      valore={prezzoDiListino(servizio.prezzoCentesimi)}
      nota={nota}
      selezionata={selezionata}
      onPress={gia ? () => onGia(quando ?? '', gia.id) : onScegli}
    />
  );
}
