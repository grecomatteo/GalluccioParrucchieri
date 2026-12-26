// Collega un calendario: cosa si vede, il nome, e l'indirizzo che nasce al tocco.
import { useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Interruttore } from '@/components/interruttore';
import { Pulsante } from '@/components/pulsante';
import {
  collegaCalendario,
  erroreNomeCalendario,
  nomeLibero,
  tipiCalendario,
  type CalendarioNuovo,
  type MieiCalendari,
  type TipoCalendario,
  type useCalendari,
} from '@/lib/gestionale';
import { tema } from '@/theme';

import { useAzioneCalendario } from './azione';
import { CampoNomeCalendario, MostraNome } from './campi';
import { useDispositivo } from './dispositivo';

export function NuovoCalendario({
  tipo,
  dati,
  esegui,
  occupato,
  onOccupato,
  onPronto,
  onGuarda,
}: {
  tipo: TipoCalendario;
  dati: MieiCalendari;
  esegui: ReturnType<typeof useCalendari>['esegui'];
  occupato: boolean;
  onOccupato: (occupato: boolean) => void;
  onPronto: (nuovo: CalendarioNuovo) => void;
  /** Chiude il pannello sull'elenco riletto. */
  onGuarda: () => void;
}) {
  const dispositivo = useDispositivo();
  const [nome, setNome] = useState(() =>
    nomeLibero(tipiCalendario.find((t) => t.tipo === tipo)?.nome ?? '', dati.calendari),
  );
  const [provato, setProvato] = useState(false);
  const [tutto, setTutto] = useState(!dati.puoSuoi);
  const [mostraNome, setMostraNome] = useState(false);
  const { fai, errore } = useAzioneCalendario(onOccupato);
  const erroreNome = erroreNomeCalendario(nome);
  return (
    <View style={{ gap: tema.spazio.m }} testID="calendario-nuovo">
      {tipo === 'google' && dispositivo !== 'web' ? (
        <AvvisoInLinea tipo="informazione">
          Google aggiunge un calendario solo dal computer. Fai prima se apri lì il gestionale e lo
          colleghi da quello.
        </AvvisoInLinea>
      ) : null}
      {dati.puoTutto && dati.puoSuoi ? (
        <Interruttore
          etichetta="Tutto il salone"
          descrizione={tutto ? 'Gli appuntamenti di tutti' : 'Solo i tuoi appuntamenti'}
          acceso={tutto}
          onCambia={setTutto}
          disattivato={occupato}
          testID="calendario-tutto"
        />
      ) : null}
      <MostraNome acceso={mostraNome} onCambia={setMostraNome} disattivato={occupato} />
      <CampoNomeCalendario
        valore={nome}
        onCambia={setNome}
        errore={provato ? erroreNome : null}
        disattivato={occupato}
      />
      {errore ? <AvvisoInLinea>{errore.testo}</AvvisoInLinea> : null}
      {/* Dopo una risposta persa un altro tocco farebbe nascere un doppione: si guarda l'elenco. */}
      {errore?.incerto ? (
        <Pulsante titolo="Guarda l’elenco" onPress={onGuarda} testID="calendario-guarda" />
      ) : (
        <Pulsante
          titolo="Crea l’indirizzo"
          inCaricamento={occupato}
          onPress={() => {
            setProvato(true);
            if (erroreNome) return;
            void fai(
              'collega',
              () => esegui((c) => collegaCalendario(c, { nome, tutto, mostraNome })),
              onPronto,
            );
          }}
          testID="calendario-crea"
        />
      )}
    </View>
  );
}
