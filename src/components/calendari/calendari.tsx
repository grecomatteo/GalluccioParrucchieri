// Calendari collegati (schermata 39): l'agenda nel calendario del telefono, in sola lettura.
// L'indirizzo vale come una chiave: si vede una volta sola, nel pannello che lo ha creato, e
// chiuso quello non c'è più in nessun posto dell'app. Dati e testi in src/lib/gestionale/calendari.ts.
import { useIsFocused } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo } from '@/components/testo';
import {
  descrizioneCalendario,
  tipiCalendario,
  useCalendari,
  useSoloLettura,
  type CalendarioCollegato,
  type CalendarioNuovo,
  type TipoCalendario,
} from '@/lib/gestionale';
import { tema } from '@/theme';

import { GestisciCalendario } from './gestisci';
import { IndirizzoPronto } from './indirizzo-pronto';
import { NuovoCalendario } from './nuovo';

type Pannello =
  | { fase: 'nuovo'; tipo: TipoCalendario }
  | { fase: 'gestisci'; calendario: CalendarioCollegato }
  | {
      fase: 'pronto';
      tipo: TipoCalendario;
      nuovo: CalendarioNuovo;
      rigenerato: boolean;
      usato: boolean;
    };

export function Calendari() {
  const attiva = useIsFocused();
  const { lettura, esegui } = useCalendari({ attiva });
  const fermo = useSoloLettura();
  const [pannello, setPannello] = useState<Pannello | null>(null);
  // Mentre il pannello si chiude il contenuto resta; a pannello sparito si dimentica, e con lui
  // l'indirizzo.
  const [aperto, setAperto] = useState(false);
  const [occupato, setOccupato] = useState(false);
  const apri = (p: Pannello) => {
    setPannello(p);
    setAperto(true);
  };
  const chiudi = () => setAperto(false);

  const dati = lettura.data;
  if (!dati) {
    return lettura.isError ? (
      <ErroreSezione onRiprova={() => void lettura.refetch()} testID="calendari-errore" />
    ) : (
      <CalendariSkeleton />
    );
  }
  const { calendari, puoTutto, puoSuoi, massimo } = dati;
  // Senza scheda non se ne aggiungono, ma quelli che ci sono si possono sempre scollegare.
  const siPuo = puoTutto || puoSuoi;
  const pieno = calendari.length >= massimo;
  const riprova = (
    <View style={{ alignItems: 'flex-start' }}>
      <Pulsante
        titolo="Riprova"
        variante="secondario"
        inCaricamento={lettura.isFetching}
        onPress={() => void lettura.refetch()}
        testID="calendari-riprova"
      />
    </View>
  );
  return (
    <>
      {lettura.isError ? (
        <View style={{ gap: tema.spazio.s }}>
          <AvvisoInLinea tipo="informazione">
            Dati non aggiornati: questi sono gli ultimi letti.
          </AvvisoInLinea>
          {riprova}
        </View>
      ) : null}
      {calendari.length > 0 ? (
        <View style={{ gap: tema.spazio.dentroUnGruppo }}>
          <Etichetta accessibilityRole="header">Collegati</Etichetta>
          <GruppoRighe testID="calendari-collegati">
            {calendari.map((c, i) => (
              <RigaDiElenco
                key={c.id}
                testID={`calendario-${c.id}`}
                icona="data"
                titolo={c.nome}
                sottotitolo={descrizioneCalendario(c)}
                onPress={() => apri({ fase: 'gestisci', calendario: c })}
                separatore={i < calendari.length - 1}
              />
            ))}
          </GruppoRighe>
        </View>
      ) : null}
      <View style={{ gap: tema.spazio.dentroUnGruppo }}>
        <Etichetta accessibilityRole="header">
          {calendari.length > 0 ? 'Collegane un altro' : 'Quale calendario usi?'}
        </Etichetta>
        {!siPuo ? (
          <AvvisoInLinea tipo="informazione">
            Il tuo account non è collegato a un barbiere, quindi non ha appuntamenti da mostrare. Lo
            collega il proprietario, da Chi può entrare.
          </AvvisoInLinea>
        ) : pieno ? (
          <AvvisoInLinea tipo="informazione">
            {`Ne hai già ${massimo}, il massimo. Scollegane uno per aggiungerne un altro.`}
          </AvvisoInLinea>
        ) : fermo ? (
          <>
            <AvvisoInLinea tipo="informazione">
              Senza rete non si collega un calendario.
            </AvvisoInLinea>
            {lettura.isError ? null : riprova}
          </>
        ) : (
          <GruppoRighe>
            {tipiCalendario.map(({ tipo, titolo, dove }, i) => (
              <RigaDiElenco
                key={tipo}
                testID={`collega-${tipo}`}
                titolo={titolo}
                sottotitolo={dove}
                onPress={() => apri({ fase: 'nuovo', tipo })}
                separatore={i < tipiCalendario.length - 1}
              />
            ))}
          </GruppoRighe>
        )}
      </View>
      <Testo stile="secondario">
        È di sola lettura: per spostare o annullare un appuntamento si usa l’agenda. Quando
        aggiornarsi lo decide il calendario, e può passare anche un giorno: per gli orari di oggi
        guarda l’agenda dell’app.
      </Testo>

      <PannelloDalBasso
        visibile={aperto}
        onChiudi={chiudi}
        onChiuso={() => setPannello(null)}
        chiudibile={!occupato && (pannello?.fase !== 'pronto' || pannello.usato)}
        titolo={
          pannello?.fase === 'gestisci'
            ? pannello.calendario.nome
            : pannello?.fase === 'pronto'
              ? 'Indirizzo pronto'
              : 'Cosa si vede'
        }
      >
        {pannello?.fase === 'nuovo' ? (
          <NuovoCalendario
            key={pannello.tipo}
            tipo={pannello.tipo}
            dati={dati}
            esegui={esegui}
            occupato={occupato}
            onOccupato={setOccupato}
            onGuarda={chiudi}
            onPronto={(nuovo) =>
              setPannello({
                fase: 'pronto',
                tipo: pannello.tipo,
                nuovo,
                rigenerato: false,
                usato: false,
              })
            }
          />
        ) : pannello?.fase === 'gestisci' ? (
          <GestisciCalendario
            key={pannello.calendario.id}
            calendario={pannello.calendario}
            esegui={esegui}
            occupato={occupato}
            onOccupato={setOccupato}
            onFatto={chiudi}
            onPronto={(nuovo) =>
              setPannello({ fase: 'pronto', tipo: 'altro', nuovo, rigenerato: true, usato: false })
            }
          />
        ) : pannello ? (
          <IndirizzoPronto
            tipo={pannello.tipo}
            indirizzo={pannello.nuovo.indirizzo}
            rigenerato={pannello.rigenerato}
            onUsato={() => setPannello((p) => (p?.fase === 'pronto' ? { ...p, usato: true } : p))}
            onFatto={chiudi}
          />
        ) : null}
      </PannelloDalBasso>
    </>
  );
}

function CalendariSkeleton() {
  return (
    <GruppoSkeleton etichetta="Caricamento dei calendari">
      <View style={{ gap: tema.spazio.dentroUnGruppo }}>
        <Skeleton larghezza="50%" altezza={tema.spazio.m} />
        {tipiCalendario.map(({ tipo }) => (
          <Skeleton key={tipo} altezza={tema.misura.tesseraIcona} raggio="riga" />
        ))}
      </View>
    </GruppoSkeleton>
  );
}
