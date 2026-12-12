// Il rifiuto di una prenotazione nel pannello dal basso: titolo e testo da
// src/lib/prenotazione/errori.ts, un'azione che dipende dal caso. Il pannello non decide cosa fare:
// lo dice la schermata con `onAzione`, che riceve l'azione dell'errore.
import { View } from 'react-native';

import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import type { AzioneErrore, ErrorePrenotazione } from '@/lib/prenotazione';
import { tema } from '@/theme';

/** Il pulsante del pannello per ogni caso. */
const pulsanti: Record<AzioneErrore, string> = {
  orario_preso: 'Scegli un altro orario',
  tuo_appuntamento: 'Ho capito',
  contatti: 'Ho capito',
  ricarica: 'Aggiorna gli orari',
  scegli_di_nuovo: 'Scegli di nuovo',
  accesso: 'Accedi di nuovo',
  rete: 'Riprova',
  generico: 'Riprova',
};

export type PropsPannelloErrore = {
  errore: ErrorePrenotazione | null;
  onAzione: (azione: AzioneErrore) => void;
  onChiudi: () => void;
};

export function PannelloErrore({ errore, onAzione, onChiudi }: PropsPannelloErrore) {
  // Riprovare ha senso solo per rete e problemi sconosciuti: si offre anche "Chiudi".
  const conChiudi = errore?.azione === 'rete' || errore?.azione === 'generico';
  return (
    <PannelloDalBasso visibile={errore !== null} onChiudi={onChiudi} titolo={errore?.titolo}>
      <View style={{ gap: tema.spazio.m }}>
        <Testo colore="testoSecondario">{errore?.testo ?? ''}</Testo>
        {errore ? (
          <Pulsante titolo={pulsanti[errore.azione]} onPress={() => onAzione(errore.azione)} />
        ) : null}
        {conChiudi ? <Pulsante titolo="Chiudi" variante="secondario" onPress={onChiudi} /> : null}
      </View>
    </PannelloDalBasso>
  );
}
