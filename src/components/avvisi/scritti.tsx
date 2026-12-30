// Gli avvisi scritti a mano nell'elenco (schermata 33): in cima quelli che partono tra pochi minuti,
// da annullare con un tocco; poi i programmati e quelli già partiti, con quanti li hanno avuti.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Card } from '@/components/card';
import { Pillola } from '@/components/pillola';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { Sezione } from '@/components/sezione';
import { Testo } from '@/components/testo';
import {
  alleOre,
  quandoParte,
  quantiClienti,
  erroreScritto,
  staPerPartire,
  testoGruppo,
  testoRigaScritto,
  useAnnullaAvviso,
  useSoloLettura,
  type AvvisiSalone,
  type AvvisoScritto,
  type useMinutoSalone,
} from '@/lib/gestionale';
import { tema } from '@/theme';

type Orologio = ReturnType<typeof useMinutoSalone>;
type Esito = { testo: string; tipo: 'errore' | 'informazione' };
/** Quanti già partiti si vedono subito. */
const inVista = 5;

export function InPartenza({
  avvisi,
  orologio,
  onEsito,
}: {
  avvisi: AvvisoScritto[];
  orologio: Orologio;
  onEsito: (esito: Esito | null) => void;
}) {
  const annulla = useAnnullaAvviso();
  const soloLettura = useSoloLettura();
  const occupato = useRef(false);
  const vicini = avvisi.filter((a) => staPerPartire(a, orologio.adesso));
  if (vicini.length === 0) return null;
  return (
    <View style={{ gap: tema.spazio.s }}>
      {vicini.map((a) => (
        <Card key={a.id} testID={`in-partenza-${a.id}`} filo="oro" style={{ gap: tema.spazio.s }}>
          <View style={{ gap: tema.spazio.xxs }}>
            <Testo stile="riga">{testoPartenza(a, orologio)}</Testo>
            <Testo stile="secondario">{`“${a.titolo}”, ${testoGruppo(a)}`}</Testo>
          </View>
          <Pulsante
            titolo="Annulla l’invio"
            variante="secondario"
            inCaricamento={annulla.isPending && annulla.variables.id === a.id}
            disattivato={soloLettura}
            onPress={() => {
              if (occupato.current) return;
              occupato.current = true;
              onEsito(null);
              annulla.mutate(a, {
                onSuccess: ({ inviati }) =>
                  onEsito({
                    tipo: 'informazione',
                    // L'elenco può essere indietro di qualche secondo: intanto era partito.
                    testo:
                      inviati > 0
                        ? `Fermato: ${quantiClienti(inviati)} ${inviati === 1 ? 'l’aveva' : 'l’avevano'} già ricevuto.`
                        : 'Annullato: non parte.',
                  }),
                onError: (e) => onEsito({ tipo: 'errore', testo: testoErroreAnnulla(e) }),
                onSettled: () => {
                  occupato.current = false;
                },
              });
            }}
            testID={`annulla-${a.id}`}
          />
        </Card>
      ))}
    </View>
  );
}

/** Il motore passa ogni pochi minuti: solo oltre è un ritardo da dire. */
const tolleranza = 6 * 60_000;

function testoPartenza(a: AvvisoScritto, { adesso, fuso }: Orologio): string {
  const quando = quandoParte(a);
  const passati = adesso.getTime() - quando.getTime();
  if (passati < 0) return `Parte ${alleOre(quando, fuso as string)}`;
  if (passati < tolleranza) return 'Sta partendo';
  return `Doveva partire ${alleOre(quando, fuso as string)}: parte appena possibile`;
}

/** Annullando, un avviso cambiato intanto si rilegge da solo: basta riguardarlo. */
export function testoErroreAnnulla(errore: unknown): string {
  const e = erroreScritto(errore);
  if (e.azione === 'ricarica') return 'Qualcuno l’ha cambiato intanto: riguardalo e riprova.';
  if (e.azione === 'incerto') return 'Non sappiamo se è stato annullato. Riprova: non fa danni.';
  return e.testo;
}

export function AvvisiScritti({
  dati,
  orologio,
  onApri,
}: {
  dati: AvvisiSalone;
  orologio: Orologio;
  onApri: () => void;
}) {
  const [tutti, setTutti] = useState(false);
  const partiti = tutti ? dati.conclusi : dati.conclusi.slice(0, inVista);
  const riga = (a: AvvisoScritto, i: number, elenco: AvvisoScritto[]) => (
    <RigaDiElenco
      key={a.id}
      titolo={a.titolo}
      sottotitolo={testoRigaScritto(a, orologio.fuso as string, orologio.adesso)}
      onPress={() => {
        onApri();
        router.push({ pathname: '/avvisi/[id]', params: { id: a.id } });
      }}
      separatore={i < elenco.length - 1}
      testID={`scritto-${a.id}`}
    />
  );
  return (
    <>
      <Sezione misura="gruppo" titolo="Programmati">
        {dati.programmati.length > 0 ? (
          <GruppoRighe testID="avvisi-programmati">{dati.programmati.map(riga)}</GruppoRighe>
        ) : (
          <Testo colore="testoSecondario">
            Nessuno in programma. Con il “+” scrivi una novità ai clienti.
          </Testo>
        )}
      </Sezione>
      {dati.conclusi.length > 0 ? (
        <Sezione misura="gruppo" titolo="Già conclusi">
          <GruppoRighe testID="avvisi-conclusi">{partiti.map(riga)}</GruppoRighe>
          {partiti.length < dati.conclusi.length ? (
            <Pillola
              titolo={`Mostra tutti (${dati.conclusi.length})`}
              onPress={() => setTutti(true)}
              style={{ alignSelf: 'flex-start' }}
              testID="tutti-i-conclusi"
            />
          ) : null}
        </Sezione>
      ) : null}
    </>
  );
}
