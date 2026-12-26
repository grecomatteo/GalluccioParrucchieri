// I due campi di un calendario collegato: come si chiama e se si vede il nome dei clienti.
import { View } from 'react-native';

import { Campo } from '@/components/campo';
import { Interruttore } from '@/components/interruttore';
import { Testo } from '@/components/testo';
import { lunghezzaNomeCalendario } from '@/lib/gestionale';
import { tema } from '@/theme';

export function CampoNomeCalendario({
  valore,
  onCambia,
  errore,
  disattivato,
}: {
  valore: string;
  onCambia: (nome: string) => void;
  errore: string | null;
  disattivato: boolean;
}) {
  return (
    <Campo
      etichetta="Come lo chiami"
      aiuto="Lo vedi solo tu, per riconoscerlo."
      value={valore}
      onChangeText={onCambia}
      errore={errore}
      maxLength={lunghezzaNomeCalendario}
      returnKeyType="done"
      disattivato={disattivato}
    />
  );
}

/**
 * Spento di partenza (GDPR art. 25). Cosa esce dall'app si legge prima di scegliere, con la levetta
 * in qualunque posizione.
 */
export function MostraNome({
  acceso,
  onCambia,
  disattivato,
}: {
  acceso: boolean;
  onCambia: (acceso: boolean) => void;
  disattivato: boolean;
}) {
  return (
    <View style={{ gap: tema.spazio.xs }}>
      <Interruttore
        etichetta="Nome del cliente"
        descrizione={acceso ? '“Taglio · Anna R.”' : '“Taglio · 30 min”'}
        acceso={acceso}
        onCambia={onCambia}
        disattivato={disattivato}
        testID="calendario-mostra-nome"
      />
      <Testo stile="secondario">
        Ora, servizio e barbiere arrivano ai server del calendario che usi, anche fuori dall’Unione
        Europea. Accendendo il nome ci arrivano anche nome e iniziale dei clienti: fallo solo se ti
        serve davvero. Se lo spegni, quelli già letti restano finché il calendario non si aggiorna.
      </Testo>
    </View>
  );
}
