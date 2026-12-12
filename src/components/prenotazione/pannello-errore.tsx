// Il rifiuto di una prenotazione nel pannello dal basso: titolo e testo da
// src/lib/prenotazione/errori.ts, un'azione che dipende dal caso. Il pannello non decide cosa fare:
// lo dice la schermata con `onAzione`, che riceve l'azione dell'errore.
import { View } from 'react-native';

import { ciSonoContatti, PulsantiContatti } from '@/components/appuntamenti/pulsanti-contatti';
import { PannelloDalBasso } from '@/components/pannello';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import type { AzioneErrore, ErrorePrenotazione } from '@/lib/prenotazione';
import type { Collegamenti } from '@/lib/salone';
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
  /**
   * `tuo_appuntamento`: apre l'appuntamento che blocca (o l'elenco). Senza, solo "Ho capito".
   */
  onVediAppuntamento?: () => void;
  /** `contatti`: "Chiama il salone" e WhatsApp sopra "Ho capito"; null se non si sono letti. */
  collegamenti?: Collegamenti | null;
};

export function PannelloErrore({
  errore,
  onAzione,
  onChiudi,
  onVediAppuntamento,
  collegamenti = null,
}: PropsPannelloErrore) {
  // Riprovare ha senso solo per rete e problemi sconosciuti: si offre anche "Chiudi".
  const conChiudi = errore?.azione === 'rete' || errore?.azione === 'generico';
  const vedi = errore?.azione === 'tuo_appuntamento' && onVediAppuntamento !== undefined;
  const contatti = errore?.azione === 'contatti' && ciSonoContatti(collegamenti);
  // Con un'azione principale (vedere l'appuntamento, chiamare) "Ho capito" passa in secondo piano.
  const secondario = vedi || contatti;
  return (
    <PannelloDalBasso visibile={errore !== null} onChiudi={onChiudi} titolo={errore?.titolo}>
      <View style={{ gap: tema.spazio.m }}>
        <Testo colore="testoSecondario">{errore?.testo ?? ''}</Testo>
        {vedi ? (
          <Pulsante
            titolo="Vedi l’appuntamento"
            onPress={onVediAppuntamento}
            testID="vedi-appuntamento"
          />
        ) : null}
        {contatti ? <PulsantiContatti collegamenti={collegamenti} /> : null}
        {errore ? (
          <Pulsante
            titolo={pulsanti[errore.azione]}
            variante={secondario ? 'secondario' : 'principale'}
            onPress={() => onAzione(errore.azione)}
          />
        ) : null}
        {conChiudi ? <Pulsante titolo="Chiudi" variante="secondario" onPress={onChiudi} /> : null}
      </View>
    </PannelloDalBasso>
  );
}
