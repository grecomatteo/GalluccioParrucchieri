// I contenuti dei pannelli del nuovo appuntamento (schermata 27): servizio, barbiere, giorno e
// ora. Ogni scelta chiude il pannello; i dati arrivano dal database (servizi e barbieri attivi,
// orari liberi del barbiere in quel giorno), mai cablati.
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { ErroreSezione } from '@/components/home/sezione';
import { GruppoScelte } from '@/components/gruppo-scelte';
import { Campo } from '@/components/campo';
import {
  aggiungiGiorni,
  confrontaDate,
  MiniCalendario,
  type DataCalendario,
  type Mese,
} from '@/components/mini-calendario';
import { leggiData, testoData } from '@/components/mini-calendario/mese';
import { Pulsante } from '@/components/pulsante';
import { RigaSelezionabile } from '@/components/riga-selezionabile';
import { GruppoSkeleton } from '@/components/skeleton';
import { OrariSkeleton, PostoVuoto, TesseraOrario } from '@/components/tessera-orario';
import { Testo } from '@/components/testo';
import { testoDurata } from '@/components/regolatore/valori';
import {
  erroriOraAMano,
  giorniAvantiStaff,
  istanteNelFuso,
  leggiOraAMano,
  useOrariLiberiSalone,
  type BarbiereDelSalone,
  type ServizioDelSalone,
} from '@/lib/gestionale';
import { useOggiNelSalone } from '@/lib/gestionale/adesso';
import { titoloGiorno } from '@/lib/gestionale/giorni';
import { adessoServer } from '@/lib/orologio';
import { prezzoDiListino } from '@/lib/prezzo';
import { formattaOra, partiNelFuso } from '@/lib/salone/fuso';
import { tema } from '@/theme';
import { scalaTestoInColonna, useScalaTesto } from '@/theme/scala-sito';

export type PropsSceltaServizio = {
  servizi: readonly ServizioDelSalone[];
  scelto: string | null;
  onScegli: (id: string) => void;
};

export function SceltaServizio({ servizi, scelto, onScegli }: PropsSceltaServizio) {
  return (
    <GruppoScelte nome="Servizio" style={{ gap: tema.spazio.s }}>
      {servizi.map((s) => (
        <RigaSelezionabile
          key={s.id}
          titolo={s.nome}
          dettaglio={testoDurata(s.durataMinuti)}
          valore={prezzoDiListino(s.prezzoCentesimi)}
          selezionata={s.id === scelto}
          onPress={() => onScegli(s.id)}
          testID={`servizio-${s.id}`}
        />
      ))}
    </GruppoScelte>
  );
}

export type PropsSceltaBarbiere = {
  /** Chi fa il servizio scelto, con la sua durata; senza servizio tutti gli attivi. */
  barbieri: readonly { barbiere: BarbiereDelSalone; durataMinuti: number | null }[];
  scelto: string | null;
  onScegli: (id: string) => void;
};

export function SceltaBarbiere({ barbieri, scelto, onScegli }: PropsSceltaBarbiere) {
  if (barbieri.length === 0) {
    return (
      <Testo stile="secondario" testID="nessun-barbiere">
        Nessun barbiere attivo fa questo servizio. Lo cambi da Salone, Servizi.
      </Testo>
    );
  }
  return (
    <GruppoScelte nome="Barbiere" style={{ gap: tema.spazio.s }}>
      {barbieri.map(({ barbiere, durataMinuti }) => (
        <RigaSelezionabile
          key={barbiere.id}
          titolo={barbiere.nome}
          dettaglio={durataMinuti === null ? undefined : testoDurata(durataMinuti)}
          selezionata={barbiere.id === scelto}
          onPress={() => onScegli(barbiere.id)}
          testID={`barbiere-${barbiere.id}`}
        />
      ))}
    </GruppoScelte>
  );
}

function righe<T>(voci: readonly T[], perRiga: number): T[][] {
  const fuori: T[][] = [];
  for (let i = 0; i < voci.length; i += perRiga) fuori.push(voci.slice(i, i + perRiga));
  return fuori;
}

export type PropsSceltaQuando = {
  servizioId: string;
  barbiereId: string;
  nomeBarbiere: string;
  fuso: string;
  /** Il giorno già scelto (AAAA-MM-GG) e l'istante scelto, se ci sono. */
  giorno: string;
  inizio: Date | null;
  /** Spostando: l'appuntamento che si sposta, il cui orario conta come libero. */
  ignora?: string | null;
  onGiorno: (giorno: string) => void;
  onScegli: (inizio: Date) => void;
};

/**
 * Il giorno sul calendario (da oggi in poi: lo staff non ha il limite dei giorni prenotabili dei
 * clienti), sotto gli orari liberi di quel barbiere e "Un'altra ora", scritta a mano ogni 5
 * minuti: fuori dall'orario il server chiede conferma al salvataggio.
 */
export function SceltaQuando({
  servizioId,
  barbiereId,
  nomeBarbiere,
  fuso,
  giorno,
  inizio,
  ignora = null,
  onGiorno,
  onScegli,
}: PropsSceltaQuando) {
  // Cambia da solo a mezzanotte, come l'agenda.
  const oggi = leggiData(useOggiNelSalone(fuso, true) ?? giorno) as DataCalendario;
  const scelto = leggiData(giorno);
  const ultimo = aggiungiGiorni(oggi, giorniAvantiStaff);
  const [mese, setMese] = useState<Mese>(() => ({
    anno: (scelto ?? oggi).anno,
    mese: (scelto ?? oggi).mese,
  }));
  const lettura = useOrariLiberiSalone(
    { servizio: servizioId, barbiere: barbiereId, giorno, ignora },
    { attiva: true },
  );
  // Cambiando giorno la lettura ha ancora gli orari del giorno di prima: non si mostrano, ma le
  // sagome occupano lo stesso spazio e il pannello non salta (0.3.0-P15).
  const orari = lettura.isPlaceholderData ? undefined : lettura.data;
  // Tre orari per riga; due con il testo ingrandito, come nella prenotazione del cliente.
  const perRiga = useScalaTesto() > scalaTestoInColonna ? 2 : 3;
  const righeInAttesa = Math.max(2, Math.ceil((lettura.data?.length ?? 0) / perRiga));

  return (
    <View style={{ gap: tema.spazio.l }}>
      <MiniCalendario
        testID="nuovo-calendario"
        mese={mese}
        oggi={oggi}
        selezionato={scelto}
        onCambiaMese={setMese}
        onSeleziona={(g) => onGiorno(testoData(g))}
        ammesso={(g) => confrontaDate(g, oggi) >= 0 && confrontaDate(g, ultimo) <= 0}
        grande
      />
      <View style={{ gap: tema.spazio.s }}>
        {/* Il giorno è scritto anche qui: cambiando mese il calendario non mostra più quello scelto
            (0.3.0-P30). */}
        <Testo stile="secondario" colore="testo">
          {`Liberi per ${nomeBarbiere}, ${titoloGiorno(giorno).toLowerCase()}`}
        </Testo>
        {lettura.isError && !orari ? (
          <ErroreSezione onRiprova={() => void lettura.refetch()} testID="orari-errore" />
        ) : !orari ? (
          <GruppoSkeleton etichetta="Caricamento degli orari">
            <OrariSkeleton righe={righeInAttesa} perRiga={perRiga} spazio={tema.spazio.s} />
          </GruppoSkeleton>
        ) : orari.length === 0 ? (
          <Testo stile="secondario" testID="orari-vuoti">
            {`Nessun orario libero per ${nomeBarbiere} in questo giorno. Puoi scrivere l’ora qui sotto.`}
          </Testo>
        ) : (
          <GruppoScelte nome="Orario" style={{ gap: tema.spazio.s }}>
            {righe(orari, perRiga).map((riga) => (
              <View
                key={riga[0]?.inizio.getTime()}
                style={{ flexDirection: 'row', gap: tema.spazio.s }}
              >
                {riga.map((o) => {
                  const p = partiNelFuso(o.inizio, fuso);
                  const ora = formattaOra(p.ore, p.minuti);
                  return (
                    <TesseraOrario
                      key={o.inizio.getTime()}
                      ora={ora}
                      etichetta={o.lasciaBuco ? `${ora}, libero, lascia un buco` : `${ora}, libero`}
                      selezionato={inizio?.getTime() === o.inizio.getTime()}
                      tono="superficie"
                      buco={o.lasciaBuco}
                      onPress={() => onScegli(o.inizio)}
                      style={{ flex: 1 }}
                      testID={`orario-${ora}`}
                    />
                  );
                })}
                {Array.from({ length: perRiga - riga.length }, (_, i) => (
                  <PostoVuoto key={`vuoto-${i}`} />
                ))}
              </View>
            ))}
          </GruppoScelte>
        )}
        {lettura.data?.some((o) => o.lasciaBuco) ? (
          <Testo stile="secondario" testID="legenda-buco">
            Tratteggiati: lasciano prima o dopo uno spazio troppo corto per un cliente. Puoi
            segnarli lo stesso.
          </Testo>
        ) : null}
      </View>
      <OraAMano giorno={giorno} fuso={fuso} onScegli={onScegli} />
    </View>
  );
}

function OraAMano({
  giorno,
  fuso,
  onScegli,
}: {
  giorno: string;
  fuso: string;
  onScegli: (inizio: Date) => void;
}) {
  const [testo, setTesto] = useState('');
  const [errore, setErrore] = useState<string | null>(null);

  function usa() {
    const letta = leggiOraAMano(testo);
    if ('errore' in letta) {
      setErrore(erroriOraAMano[letta.errore]);
      return;
    }
    const istante = istanteNelFuso(giorno, letta.minuti, fuso);
    if (!istante) {
      setErrore('Quest’ora non c’è in questo giorno, per il cambio dell’ora.');
      return;
    }
    if (istante.getTime() <= adessoServer().getTime()) {
      setErrore('Quest’ora è già passata: scegline una da adesso in poi.');
      return;
    }
    setErrore(null);
    onScegli(istante);
  }

  return (
    <View style={{ gap: tema.spazio.s }}>
      <Campo
        etichetta="Un’altra ora"
        icona="orario"
        value={testo}
        onChangeText={(t) => {
          setTesto(t);
          if (errore) setErrore(null);
        }}
        placeholder="Per esempio 18:45"
        // Su iPhone la tastiera con i due punti; su Android quella dei numeri ("930" va bene).
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'}
        maxLength={5}
        autoComplete="off"
        returnKeyType="done"
        onSubmitEditing={usa}
        errore={errore}
        aiuto="Ogni 5 minuti. Fuori orario ti chiediamo conferma."
        testID="ora-a-mano"
      />
      <Pulsante titolo="Usa quest’ora" variante="secondario" onPress={usa} testID="usa-ora" />
    </View>
  );
}
