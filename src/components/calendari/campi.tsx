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

/** Spento di partenza (GDPR art. 25): acceso, quel nome arriva a un servizio fuori dall'app. */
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
        {acceso
          ? 'Nome e iniziale dei clienti finiscono anche nei server del calendario che usi. Accendilo solo se ti serve davvero.'
          : 'Il nome dei clienti resta nell’app.'}
      </Testo>
    </View>
  );
}
