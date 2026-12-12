// Dettaglio di un appuntamento (schermate 15 e 16): giorno e ora grandi, fino a quando si disdice
// dall'app (dal limite del server, `modificabile_fino`), servizio, barbiere, durata, prezzo, "Al
// calendario" e "Indicazioni". Entro il limite "Disdici" apre il pannello di conferma; oltre il
// limite, al posto di "Disdici", i contatti del salone. Il server ricontrolla sempre: se rifiuta
// (`oltre_limite`, per esempio con l'ora del telefono sbagliata) si mostrano i contatti.
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { CardValori, CardValoriSkeleton } from '@/components/card-valori';
import { ErroreSezione } from '@/components/home/sezione';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo } from '@/components/testo';
import {
  comeContattare,
  durataTesto,
  fraseLimite,
  frasePostoLiberato,
  giornoEOra,
  giornoEsteso,
  modificabile,
  statoTesto,
  useAnnulla,
  useMieiAppuntamenti,
  useRileggiSeManca,
  type Appuntamento,
} from '@/lib/appuntamenti';
import { useAggiungiAlCalendario } from '@/lib/calendario/usa';
import { adessoServer } from '@/lib/orologio';
import {
  erroreDiPrenotazione,
  prezzoEsteso,
  useRegole,
  type ErrorePrenotazione,
} from '@/lib/prenotazione';
import { collegamentiContatti, useSalone, type Collegamenti } from '@/lib/salone';
import { tema } from '@/theme';
import { scalaTestoInColonna, useScalaTesto } from '@/theme/scala-sito';

const etichetta = 'Appuntamento';

export type PropsDettaglioAppuntamento = {
  id: string;
  onIndietro: () => void;
  /** Dopo una disdetta riuscita: di solito all'elenco, con l'avviso. */
  onDisdetto: () => void;
  /** Sessione scaduta durante la disdetta. */
  onAccesso: () => void;
  /** "Sposta": al passo 2 da solo, con servizio e barbiere dell'appuntamento. */
  onSposta: (id: string) => void;
  /**
   * "Riprenota" da un passato: al passo 2 con servizio e barbiere (`servizio` vuoto: al passo 1,
   * perché il servizio non c'è più o ce n'è già uno in programma).
   */
  onRiprenota: (p: { servizio: string | null; barbiere: string }) => void;
};

export function DettaglioAppuntamento({
  id,
  onIndietro,
  onDisdetto,
  onAccesso,
  onSposta,
  onRiprenota,
}: PropsDettaglioAppuntamento) {
  const miei = useMieiAppuntamenti();
  const regole = useRegole();
  const salone = useSalone();
  const fuso = regole.data?.fuso;
  const trovato = miei.data?.find((a) => a.id === id);
  // Una cache senza l'appuntamento non basta per dire "non c'è": si rilegge una volta.
  useRileggiSeManca(miei, trovato !== undefined);
  // Anche i contatti: senza, oltre il limite la frase direbbe "passa in salone" e mancherebbero i
  // pulsanti per chiamare. Se la loro lettura fallisce il dettaglio si mostra comunque.
  const inAttesa =
    (!trovato && (!miei.isFetchedAfterMount || miei.isFetching)) || !fuso || salone.isPending;
  // Senza l'appuntamento, una lettura fallita è un errore di rete, non "non c'è".
  const errore = (miei.isError && (!miei.data || !trovato)) || (regole.isError && !regole.data);

  if (errore) {
    return (
      <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
        <ErroreSezione
          onRiprova={() => {
            void miei.refetch();
            void regole.refetch();
          }}
        />
      </SchermataTestata>
    );
  }
  if (inAttesa || !fuso) return <DettaglioSkeleton onIndietro={onIndietro} />;
  if (!trovato) {
    return (
      <SchermataTestata etichetta={etichetta} onIndietro={onIndietro} titolo="Non lo trovo.">
        <Testo colore="testoSecondario">Questo appuntamento non è tra i tuoi, o non c’è più.</Testo>
        <Pulsante titolo="I tuoi appuntamenti" variante="secondario" onPress={onIndietro} />
      </SchermataTestata>
    );
  }
  return (
    <Contenuto
      appuntamento={trovato}
      fuso={fuso}
      collegamenti={salone.data ? collegamentiContatti(salone.data.contatti, Platform.OS) : null}
      contattiSalone={salone.data?.contatti ?? null}
      onIndietro={onIndietro}
      onDisdetto={onDisdetto}
      onAccesso={onAccesso}
      onSposta={() => onSposta(trovato.id)}
      onRiprenota={() => {
        // Un altro appuntamento in programma per lo stesso servizio: il server rifiuterebbe
        // (`gia_prenotato`). Il passo 1 lo segna già ("Ne hai già uno"), con il collegamento.
        const adesso = adessoServer();
        const giaInProgramma = (miei.data ?? []).some(
          (x) =>
            x.stato === 'prenotato' && x.servizio.id === trovato.servizio.id && x.fine > adesso,
        );
        onRiprenota({
          servizio: trovato.servizio.attivo && !giaInProgramma ? trovato.servizio.id : null,
          barbiere: trovato.barbiere.id,
        });
      }}
    />
  );
}

function apri(url: string) {
  void Linking.openURL(url).catch(() => undefined);
}

function Contenuto({
  appuntamento: a,
  fuso,
  collegamenti: contattiLetti,
  contattiSalone,
  onIndietro,
  onDisdetto,
  onAccesso,
  onSposta,
  onRiprenota,
}: {
  appuntamento: Appuntamento;
  fuso: string;
  /** null se i contatti del salone non si sono letti. */
  collegamenti: Collegamenti | null;
  contattiSalone: Parameters<typeof useAggiungiAlCalendario>[1];
  onIndietro: () => void;
  onDisdetto: () => void;
  onAccesso: () => void;
  onSposta: () => void;
  onRiprenota: () => void;
}) {
  // Con il testo grande "Calendario" e "Indicazioni" vanno uno sotto l'altro se non stanno.
  const inColonna = useScalaTesto() > scalaTestoInColonna;
  const collegamenti = contattiLetti ?? {};
  const adesso = adessoServer();
  useRidisegnaAl([a.modificabileFino, a.inizio, a.fine], adesso);
  const futuro = a.stato === 'prenotato' && a.fine > adesso;
  const iniziato = a.inizio <= adesso;
  const siDisdice = modificabile(a, adesso);
  const limite = fraseLimite(a, fuso, adesso);
  const stato = statoTesto(a, adesso);
  const calendario = useAggiungiAlCalendario(fuso, contattiSalone, { annuncia: false });
  const [conferma, setConferma] = useState(false);
  const [rifiuto, setRifiuto] = useState<ErrorePrenotazione | null>(null);
  const annulla = useAnnulla();
  const inviando = useRef(false);

  function disdici() {
    if (inviando.current) return;
    inviando.current = true;
    setRifiuto(null);
    annulla.mutate(a.id, {
      onSuccess: () => {
        setConferma(false);
        onDisdetto();
      },
      onError: (e) => {
        inviando.current = false;
        const errore = erroreDiPrenotazione(e);
        if (errore.azione === 'accesso') {
          setConferma(false);
          onAccesso();
          return;
        }
        setRifiuto(errore);
      },
    });
  }

  const contatti = (
    <>
      {collegamenti.telefono ? (
        <Pulsante
          titolo="Chiama il salone"
          icona="telefono"
          onPress={() => apri(collegamenti.telefono as string)}
        />
      ) : null}
      {collegamenti.whatsapp ? (
        <Pulsante
          titolo="Scrivi al salone su WhatsApp"
          variante="secondario"
          onPress={() => apri(collegamenti.whatsapp as string)}
        />
      ) : null}
    </>
  );

  const pulsanteDisdici = (
    <Pulsante
      titolo="Disdici"
      variante="pericolo"
      etichetta="Disdici l’appuntamento"
      onPress={() => {
        setRifiuto(null);
        setConferma(true);
      }}
      testID="disdici"
    />
  );
  // Un passato che si può rifare: fatto, "Concluso" (finito ma non ancora segnato dal salone, il
  // caso di quasi tutti finché il gestionale non c'è), non presentato, disdetto o annullato. Non
  // il vecchio di uno spostamento: c'è già il nuovo.
  const siRiprenota =
    a.stato === 'svolto' ||
    a.stato === 'mancato' ||
    (a.stato === 'prenotato' && !futuro) ||
    (a.stato === 'annullato' && a.motivo !== 'spostato');
  const piede = futuro ? (
    iniziato ? null : siDisdice ? (
      a.servizio.attivo ? (
        <View style={{ gap: tema.spazio.xs }}>
          <Pulsante
            titolo="Sposta"
            etichetta="Sposta l’appuntamento"
            onPress={onSposta}
            testID="sposta"
          />
          {pulsanteDisdici}
        </View>
      ) : (
        pulsanteDisdici
      )
    ) : collegamenti.telefono || collegamenti.whatsapp ? (
      <View style={{ gap: tema.spazio.xs }}>{contatti}</View>
    ) : null
  ) : siRiprenota ? (
    <Pulsante titolo="Riprenota" variante="secondario" onPress={onRiprenota} testID="riprenota" />
  ) : null;

  return (
    <SchermataTestata
      testID="dettaglio-appuntamento"
      etichetta={etichetta}
      onIndietro={onIndietro}
      sopraIlTitolo={<Etichetta>{giornoEsteso(a.inizio, fuso, adesso)}</Etichetta>}
      titolo={giornoEOra(a.inizio, fuso)}
      piede={piede}
    >
      {stato ? (
        <Testo stile="riga" colore="testoSecondario" testID="stato">
          {stato}
        </Testo>
      ) : limite ? (
        <Testo colore="testoSecondario">{limite}</Testo>
      ) : futuro ? (
        <Testo colore="testoSecondario">
          {`Manca poco: da qui non si può più spostare né disdire. Per cambiarlo ${comeContattare(contattiLetti)}.`}
        </Testo>
      ) : null}
      <CardValori
        voci={[
          { etichetta: 'Servizio', valore: a.servizio.nome },
          { etichetta: 'Barbiere', valore: a.barbiere.nome },
          { etichetta: 'Durata', valore: durataTesto(a) },
          {
            etichetta: futuro ? 'Da pagare in salone' : 'Prezzo',
            valore: prezzoEsteso(a.prezzoCentesimi),
          },
        ]}
      />
      {futuro && !iniziato ? (
        <View style={{ gap: tema.spazio.xs }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tema.spazio.xs }}>
            <Pulsante
              titolo="Calendario"
              etichetta="Aggiungi al calendario"
              icona="data"
              variante="secondario"
              style={{ flexGrow: 1, flexBasis: inColonna ? 'auto' : 0, minWidth: '40%' }}
              onPress={() =>
                void calendario.aggiungi({
                  id: a.id,
                  servizio: a.servizio.nome,
                  barbiere: a.barbiere.nome,
                  inizio: a.inizio,
                  fine: a.fine,
                })
              }
            />
            {collegamenti.mappa ? (
              <Pulsante
                titolo="Indicazioni"
                etichetta="Indicazioni per il salone"
                icona="indicazioni"
                variante="secondario"
                style={{ flexGrow: 1, flexBasis: inColonna ? 'auto' : 0, minWidth: '40%' }}
                onPress={() => apri(collegamenti.mappa as string)}
              />
            ) : null}
          </View>
          {calendario.avviso ? (
            <AvvisoInLinea tipo="informazione">{calendario.avviso}</AvvisoInLinea>
          ) : null}
        </View>
      ) : null}

      <PannelloDalBasso
        visibile={conferma}
        onChiudi={() => {
          if (!annulla.isPending) setConferma(false);
        }}
        titolo="Disdici?"
      >
        <View style={{ gap: tema.spazio.m }}>
          <Testo colore="testoSecondario">{frasePostoLiberato(a, fuso, adesso)}</Testo>
          {rifiuto ? <AvvisoInLinea>{`${rifiuto.titolo}. ${rifiuto.testo}`}</AvvisoInLinea> : null}
          {rifiuto?.azione === 'contatti' ? (
            <>
              {contatti}
              <Pulsante titolo="Chiudi" variante="secondario" onPress={() => setConferma(false)} />
            </>
          ) : rifiuto?.azione === 'ricarica' ? (
            <Pulsante titolo="Chiudi" variante="secondario" onPress={() => setConferma(false)} />
          ) : (
            <>
              <Pulsante
                titolo={rifiuto ? 'Riprova' : 'Sì, disdici'}
                variante="pericolo"
                inCaricamento={annulla.isPending}
                onPress={disdici}
                testID="conferma-disdetta"
              />
              <Pulsante
                titolo="No, lo tengo"
                variante="secondario"
                disattivato={annulla.isPending}
                onPress={() => setConferma(false)}
              />
            </>
          )}
        </View>
      </PannelloDalBasso>
    </SchermataTestata>
  );
}

export function DettaglioSkeleton({ onIndietro }: Pick<PropsDettaglioAppuntamento, 'onIndietro'>) {
  return (
    <SchermataTestata etichetta={etichetta} onIndietro={onIndietro}>
      <GruppoSkeleton etichetta="Caricamento dell’appuntamento" style={{ gap: tema.spazio.s }}>
        <Skeleton altezza={tema.spazio.m} larghezza="40%" />
        <Skeleton
          altezza={tema.testo.titoloL.stile.lineHeight ?? tema.spazio.xxl}
          larghezza="70%"
        />
        <Skeleton altezza={tema.spazio.l} larghezza="90%" />
      </GruppoSkeleton>
      <CardValoriSkeleton />
    </SchermataTestata>
  );
}

/**
 * Ridisegna la schermata quando passa il prossimo di questi istanti (limite, inizio, fine): con la
 * schermata aperta "Disdici" sparisce al limite e lo stato passa a "In corso" e "Concluso".
 */
function useRidisegnaAl(istanti: (Date | null)[], adesso: Date) {
  const [, ridisegna] = useState(0);
  const prossimo = istanti
    .filter((d): d is Date => d !== null && d > adesso)
    .reduce<number | null>(
      (min, d) => (min === null ? d.getTime() : Math.min(min, d.getTime())),
      null,
    );
  const attesa = prossimo === null ? null : prossimo - adesso.getTime();
  useEffect(() => {
    // setTimeout regge al massimo circa 24 giorni: oltre, non serve ridisegnare.
    if (attesa === null || attesa > 2 ** 31 - 1) return;
    const t = setTimeout(() => ridisegna((n) => n + 1), attesa + 50);
    return () => clearTimeout(t);
  }, [attesa]);
}
