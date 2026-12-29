// Un calendario già collegato: nome, cosa si vede, "Rigenera l'indirizzo" e "Scollega". Le ultime
// due spengono l'indirizzo che il calendario sta usando, quindi chiedono prima conferma.
import { useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import {
  cambiaCalendario,
  erroreNomeCalendario,
  rigeneraCalendario,
  scollegaCalendario,
  type CalendarioCollegato,
  type CalendarioNuovo,
  type useCalendari,
} from '@/lib/gestionale';
import { tema } from '@/theme';

import { useAzioneCalendario } from './azione';
import { CampoNomeCalendario, MostraNome } from './campi';

const conferme = {
  rigenera: {
    testo:
      'L’indirizzo di adesso smette subito di funzionare. Nel tuo calendario dovrai togliere quello vecchio e aggiungere quello nuovo.',
    titolo: 'Crea un indirizzo nuovo',
  },
  scollega: {
    testo:
      'L’indirizzo smette subito di funzionare. Quello che il tuo calendario ha già letto può restare finché non lo togli anche da lì.',
    titolo: 'Scollega',
  },
} as const;

export function GestisciCalendario({
  calendario,
  esegui,
  occupato,
  onOccupato,
  onFatto,
  onPronto,
}: {
  calendario: CalendarioCollegato;
  esegui: ReturnType<typeof useCalendari>['esegui'];
  occupato: boolean;
  onOccupato: (occupato: boolean) => void;
  onFatto: () => void;
  onPronto: (nuovo: CalendarioNuovo) => void;
}) {
  const { id } = calendario;
  const [nome, setNome] = useState(calendario.nome);
  const [mostraNome, setMostraNome] = useState(calendario.mostraNome);
  const [chiesto, setChiesto] = useState<keyof typeof conferme | null>(null);
  const { fai, quale, errore, pulisci } = useAzioneCalendario(onOccupato);
  // L'errore di un'azione non resta scritto sotto la conferma di un'altra.
  const chiedi = (cosa: typeof chiesto) => {
    pulisci();
    setChiesto(cosa);
  };
  const erroreNome = erroreNomeCalendario(nome);
  const cambiato = nome.trim() !== calendario.nome || mostraNome !== calendario.mostraNome;
  const avviso = errore ? <AvvisoInLinea>{errore.testo}</AvvisoInLinea> : null;

  if (chiesto) {
    const { testo, titolo } = conferme[chiesto];
    return (
      <View style={{ gap: tema.spazio.m }} testID={`calendario-conferma-${chiesto}`}>
        <Testo colore="testoSecondario">{testo}</Testo>
        {avviso}
        <Pulsante
          titolo={titolo}
          variante="pericolo"
          inCaricamento={occupato}
          onPress={() =>
            chiesto === 'rigenera'
              ? void fai(chiesto, () => esegui((c) => rigeneraCalendario(c, id)), onPronto)
              : void fai(chiesto, () => esegui((c) => scollegaCalendario(c, id)), onFatto)
          }
          testID="calendario-conferma"
        />
        <Pulsante
          titolo="Lascia com’è"
          variante="secondario"
          disattivato={occupato}
          onPress={() => chiedi(null)}
        />
      </View>
    );
  }
  return (
    <View style={{ gap: tema.spazio.m }} testID="calendario-gestisci">
      <MostraNome acceso={mostraNome} onCambia={setMostraNome} disattivato={occupato} />
      <CampoNomeCalendario
        valore={nome}
        onCambia={setNome}
        errore={erroreNome}
        disattivato={occupato}
      />
      {avviso}
      <Pulsante
        titolo="Salva"
        disattivato={!cambiato || erroreNome !== null}
        inCaricamento={quale === 'cambia'}
        onPress={() =>
          void fai(
            'cambia',
            () => esegui((c) => cambiaCalendario(c, { id, nome, mostraNome })),
            onFatto,
          )
        }
        testID="calendario-salva"
      />
      <Pulsante
        titolo="Crea un indirizzo nuovo"
        variante="secondario"
        disattivato={occupato}
        onPress={() => chiedi('rigenera')}
        testID="calendario-rigenera"
      />
      <Pulsante
        titolo="Scollega"
        variante="pericolo"
        disattivato={occupato}
        onPress={() => chiedi('scollega')}
        testID="calendario-scollega"
      />
    </View>
  );
}
