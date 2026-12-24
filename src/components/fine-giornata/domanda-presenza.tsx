// Cambiare idea su un appuntamento solo: già confermato ("Correggi", anche dal dettaglio
// dell'appuntamento) o rimasto indietro oltre il limite ("Segna", solo il proprietario). Sta dentro
// un pannello già aperto; il timbro segue la risposta (migrazione 0054).
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Testo, Titolo } from '@/components/testo';
import {
  erroreDelSalone,
  testoCorrezione,
  useCorreggiPresenza,
  type RigaFineGiornata,
} from '@/lib/gestionale';
import { tema } from '@/theme';

type Domanda = { cliente: string; confermato: boolean; eraVenuto: boolean };

export function titoloDomanda({ cliente, confermato, eraVenuto }: Domanda): string {
  if (!confermato) return `${cliente} è venuto?`;
  return eraVenuto ? 'Non è venuto?' : 'Era venuto?';
}

export function testoErroreConferma(errore: unknown): string {
  const e = erroreDelSalone(errore);
  // Il testo comune parla del "non venuto" segnato prima dell'ora: qui è un orario spostato intanto.
  if (e.codice === 'non_ancora_iniziato') {
    return 'Un appuntamento è stato spostato e non è ancora iniziato. Guarda la lista aggiornata e riprova.';
  }
  if (e.azione === 'rete') {
    return 'Connessione assente o lenta. Riprova: se la conferma era già arrivata, non cambia niente.';
  }
  return `${e.titolo}. ${e.testo}`;
}

export type PropsDomandaPresenza = Domanda & {
  id: string;
  versione: string;
  /** AAAA-MM-GG: il giorno dell'appuntamento. */
  giorno: string;
  /** Il titolo qui dentro, quando non lo ha già il pannello. */
  conTitolo?: boolean;
  disattivata?: boolean;
  onOccupato: (occupato: boolean) => void;
  onChiudi: () => void;
  onEsito: (testo: string, errore: boolean) => void;
};

export function DomandaPresenza({
  id,
  versione,
  giorno,
  conTitolo = false,
  disattivata = false,
  onOccupato,
  onChiudi,
  onEsito,
  ...domanda
}: PropsDomandaPresenza) {
  const { cliente, confermato, eraVenuto } = domanda;
  const correggi = useCorreggiPresenza();
  const inVolo = useRef(false);
  // Se la domanda sparisce a metà, il pannello non resta bloccato come "occupato".
  useEffect(() => () => onOccupato(false), [onOccupato]);

  function manda(venuto: boolean) {
    if (inVolo.current) return;
    inVolo.current = true;
    onOccupato(true);
    correggi.mutate(
      { id, venuto, versione, giorno },
      {
        onSuccess: (e) => onEsito(testoCorrezione(cliente, venuto, e.timbro), false),
        onError: (errore) =>
          onEsito(
            // Qui è un appuntamento solo, non una lista in cui uno è passato a un altro.
            erroreDelSalone(errore).codice === 'non_tuo'
              ? 'È di un altro barbiere: può cambiarlo solo chi lo ha fatto o il proprietario.'
              : testoErroreConferma(errore),
            true,
          ),
        onSettled: () => {
          inVolo.current = false;
          onOccupato(false);
        },
      },
    );
  }

  return (
    <View style={{ gap: tema.spazio.m }} testID="domanda-presenza">
      {conTitolo ? <Titolo livello="s">{titoloDomanda(domanda)}</Titolo> : null}
      <Testo>
        {!confermato
          ? 'Se è venuto prende il timbro, a meno che la carta sia già piena.'
          : eraVenuto
            ? `${cliente} è segnato come venuto. Se ha preso il timbro, lo togliamo dalla carta.`
            : `${cliente} è segnato come non venuto. Se la carta non è piena, prende il timbro.`}
      </Testo>
      {confermato ? (
        <Pulsante
          titolo={eraVenuto ? 'Segna come non venuto' : 'Segna come venuto'}
          onPress={() => manda(!eraVenuto)}
          inCaricamento={correggi.isPending}
          disattivato={disattivata}
          testID="correzione-conferma"
        />
      ) : (
        <>
          <Pulsante
            titolo="Sì, è venuto"
            onPress={() => manda(true)}
            inCaricamento={correggi.isPending}
            disattivato={disattivata}
            testID="correzione-venuto"
          />
          <Pulsante
            titolo="No, è mancato"
            variante="secondario"
            onPress={() => manda(false)}
            disattivato={disattivata || correggi.isPending}
            testID="correzione-mancato"
          />
        </>
      )}
      <Pulsante
        titolo="Lascia com’è"
        variante="secondario"
        onPress={onChiudi}
        disattivato={correggi.isPending}
      />
    </View>
  );
}

export type DaCorreggere = Pick<
  RigaFineGiornata,
  'id' | 'versione' | 'cliente' | 'confermato' | 'stato'
>;

/** La domanda su un appuntamento solo, nel suo pannello: fine giornata e storico del cliente. */
export function PannelloCorrezione({
  riga,
  giorno,
  onChiudi,
  onEsito,
}: {
  riga: DaCorreggere | null;
  giorno: string;
  onChiudi: () => void;
  onEsito: (testo: string, errore: boolean) => void;
}) {
  const [occupato, setOccupato] = useState(false);
  const domanda = riga && {
    cliente: riga.cliente ?? 'Cliente',
    confermato: riga.confermato,
    eraVenuto: riga.stato === 'svolto',
  };
  return (
    <PannelloDalBasso
      visibile={riga !== null}
      onChiudi={onChiudi}
      chiudibile={!occupato}
      titolo={domanda ? titoloDomanda(domanda) : undefined}
    >
      {riga && domanda ? (
        <DomandaPresenza
          {...domanda}
          id={riga.id}
          versione={riga.versione}
          giorno={giorno}
          onOccupato={setOccupato}
          onChiudi={onChiudi}
          onEsito={onEsito}
        />
      ) : null}
    </PannelloDalBasso>
  );
}
