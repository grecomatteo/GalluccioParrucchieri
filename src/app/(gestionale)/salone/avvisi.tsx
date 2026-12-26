// Avvisi su Telegram (T3-14, migrazione 0049): il proprietario collega la sua chat e riceve gli
// avvisi del salone su cui può fare qualcosa, con parole semplici. Solo il proprietario: ognuno
// collega e scollega solo la sua chat. Telegram è fuori dall'UE: il trasferimento della chat e dei
// testi degli avvisi si basa sul consenso esplicito (art. 49.1.a GDPR), che il proprietario dà
// toccando "Collega Telegram" dopo la riga che lo spiega (decisione T3-14).
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { apriCollegamento } from '@/components/home/apri';
import { ErroreSezione } from '@/components/home/sezione';
import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  apreDaSolo,
  erroreAvvisiTelegram,
  giornoCollegamento,
  useAvvisiTelegram,
  useCollegaTelegram,
  useScollegaTelegram,
  useSoloLettura,
  validitaLinkTelegram,
} from '@/lib/gestionale';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

const quando = [
  'le notifiche ai clienti si fermano o sono in ritardo;',
  'le email del giorno stanno per finire;',
  'le email delle notifiche di oggi sono finite.',
];

export default function AvvisiTelegram() {
  return (
    <>
      <TitoloPagina titolo="Avvisi su Telegram" />
      <SoloProprietario>
        <ColonnaGestionale testID="avvisi-telegram">
          <View style={{ gap: tema.spazio.xs }}>
            <Titolo livello="m">Avvisi su Telegram.</Titolo>
            <Testo colore="testoSecondario">
              Un messaggio sul telefono quando c’è qualcosa da sapere sul salone. Il tecnico li
              riceve comunque tutti.
            </Testo>
          </View>
          <View style={{ gap: tema.spazio.xxs }}>
            <Etichetta>Ti scriviamo quando</Etichetta>
            {quando.map((riga) => (
              <View key={riga} style={{ flexDirection: 'row', gap: tema.spazio.xs }}>
                {/* Il punto è solo grafico: il lettore di schermo legge la riga e basta. */}
                <Testo aria-hidden importantForAccessibility="no-hide-descendants">
                  ·
                </Testo>
                <Testo style={{ flex: 1 }}>{riga}</Testo>
              </View>
            ))}
          </View>
          <Stato />
          <Testo stile="secondario" colore="testoSecondario">
            Negli avvisi non ci sono mai dati dei clienti. Il numero della tua chat resta sul server
            del salone finché non scolleghi.
          </Testo>
        </ColonnaGestionale>
      </SoloProprietario>
    </>
  );
}

function Stato() {
  // Il link aperto: finché il collegamento non arriva la pagina si rilegge da sola, e "Apri di
  // nuovo" riusa lo stesso codice finché vale (15 minuti sul server; qui 14 per sicurezza). Poi
  // la pagina smette di rileggersi e dice che il link è scaduto.
  const [aperto, setAperto] = useState<{ link: string; il: number } | null>(null);
  const [scaduto, setScaduto] = useState(false);
  // Sul sito il link arriva senza aprirsi: serve un secondo tocco (vedi apreDaSolo).
  const [daAprire, setDaAprire] = useState(false);
  const link = aperto?.link ?? null;
  const stato = useAvvisiTelegram({ inAttesa: link !== null });
  useEffect(() => {
    if (!aperto) return;
    const timer = setTimeout(
      () => {
        setAperto(null);
        setScaduto(true);
      },
      Math.max(0, aperto.il + validitaLinkTelegram - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [aperto]);
  const collega = useCollegaTelegram();
  const scollega = useScollegaTelegram();
  const soloLettura = useSoloLettura();
  const errore = collega.error ?? scollega.error;

  if (stato.data === undefined) {
    return stato.isError ? (
      <ErroreSezione onRiprova={() => void stato.refetch()} testID="errore-avvisi-telegram" />
    ) : (
      <GruppoSkeleton etichetta="Caricamento degli avvisi">
        <View style={{ gap: tema.spazio.s }} testID="attesa-avvisi-telegram">
          <Skeleton altezza={tema.misura.campo} raggio="riga" />
          <Skeleton altezza={tema.misura.pulsantePrincipale} raggio="riga" />
        </View>
      </GruppoSkeleton>
    );
  }

  const { bot, collegatoIl, chatFinale } = stato.data;
  const avvisoErrore = errore ? (
    <AvvisoInLinea>{testoErrore(errore)}</AvvisoInLinea>
  ) : soloLettura ? (
    <AvvisoInLinea tipo="informazione">
      Senza rete il collegamento non si può cambiare.
    </AvvisoInLinea>
  ) : null;

  if (collegatoIl) {
    const giorno = giornoCollegamento(collegatoIl);
    return (
      <View style={{ gap: tema.spazio.s }} testID="avvisi-collegati">
        <AvvisoInLinea tipo="informazione">
          {(giorno ? `Collegato dal ${giorno}` : 'Collegato') +
            (chatFinale ? `, alla chat di Telegram che finisce con ${chatFinale}.` : '.')}
        </AvvisoInLinea>
        {avvisoErrore}
        <View style={{ alignItems: 'flex-start' }}>
          <Pulsante
            titolo="Scollega"
            variante="secondario"
            disattivato={soloLettura}
            inCaricamento={scollega.isPending}
            onPress={() => {
              setAperto(null);
              setScaduto(false);
              collega.reset();
              scollega.mutate();
            }}
            testID="scollega-telegram"
          />
        </View>
      </View>
    );
  }

  if (!bot) {
    return (
      <AvvisoInLinea tipo="informazione">
        Gli avvisi su Telegram non sono ancora attivi sul server. Quando lo saranno, li colleghi da
        qui.
      </AvvisoInLinea>
    );
  }

  return (
    <View style={{ gap: tema.spazio.s }} testID="avvisi-da-collegare">
      {link ? (
        <AvvisoInLinea tipo="informazione">
          {daAprire
            ? 'Tocca Apri Telegram, poi su Telegram premi Avvia. Questa pagina si aggiorna da sola entro mezzo minuto.'
            : 'Su Telegram premi Avvia. Questa pagina si aggiorna da sola entro mezzo minuto.'}
        </AvvisoInLinea>
      ) : (
        <>
          {scaduto ? (
            <AvvisoInLinea tipo="informazione">
              Il link per Telegram è scaduto. Se vuoi ancora gli avvisi, collega di nuovo.
            </AvvisoInLinea>
          ) : null}
          <Testo>Serve l’app Telegram su questo telefono, o su un altro con il tuo account.</Testo>
          <Testo stile="secondario" colore="testoSecondario" testID="trasferimento-telegram">
            Telegram è un servizio fuori dall’Unione europea: collegando, accetti che riceva il
            numero della tua chat e il testo degli avvisi.
          </Testo>
        </>
      )}
      {avvisoErrore}
      <View style={{ alignItems: 'flex-start' }}>
        <Pulsante
          titolo={
            link ? (daAprire ? 'Apri Telegram' : 'Apri di nuovo Telegram') : 'Collega Telegram'
          }
          icona="campanella"
          variante={link && !daAprire ? 'secondario' : 'principale'}
          disattivato={soloLettura}
          inCaricamento={collega.isPending}
          onPress={() => {
            scollega.reset();
            if (aperto && Date.now() - aperto.il < validitaLinkTelegram) {
              // Aperto dentro il tocco: sul sito il browser non lo blocca.
              apriCollegamento(aperto.link);
              setDaAprire(false);
              return;
            }
            setScaduto(false);
            collega.mutate(undefined, {
              onSuccess: (nuovo) => {
                setAperto({ link: nuovo, il: Date.now() });
                setDaAprire(!apreDaSolo());
              },
            });
          }}
          testID="collega-telegram"
        />
      </View>
    </View>
  );
}

function testoErrore(errore: unknown): string {
  const e = erroreAvvisiTelegram(errore);
  return e.testo ? `${e.titolo} ${e.testo}` : e.titolo;
}
