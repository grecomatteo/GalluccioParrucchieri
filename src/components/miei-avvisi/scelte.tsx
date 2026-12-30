// "Scegli cosa ricevere", aperta dall'elenco degli avvisi: gli stessi interruttori di Profilo →
// Notifiche, solo quelli degli avvisi del salone. Sta nella pila degli avvisi, così la freccia
// riporta all'elenco: aprendo il profilo da qui si impilava un secondo gruppo di schede.
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/errore-sezione';
import { InterruttoriConsensi } from '@/components/profilo/consenso';
import { SchermataTestata } from '@/components/schermata-testata';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { useProfilo } from '@/lib/profilo';
import { profiloNonTrovato } from '@/lib/profilo/azioni';
import { useSessione } from '@/lib/sessione';
import { tema } from '@/theme';

export function SceltaMieiAvvisi({ onIndietro }: { onIndietro: () => void }) {
  const idUtente = useSessione().sessione?.user.id ?? '';
  const profilo = useProfilo();
  const dati = profilo.data;
  return (
    <SchermataTestata
      testID="scelte-avvisi"
      etichetta="Novità dal salone"
      onIndietro={onIndietro}
      titolo="Cosa ricevi."
    >
      {dati ? (
        <InterruttoriConsensi idUtente={idUtente} dati={dati} />
      ) : dati === null ? (
        <AvvisoInLinea>{profiloNonTrovato}</AvvisoInLinea>
      ) : profilo.isError ? (
        <ErroreSezione onRiprova={() => void profilo.refetch()} testID="errore-scelte" />
      ) : (
        <GruppoSkeleton etichetta="Caricamento delle scelte">
          <View style={{ gap: tema.spazio.s }}>
            <Skeleton altezza={tema.misura.campo} raggio="riga" />
            <Skeleton altezza={tema.misura.campo} raggio="riga" />
          </View>
        </GruppoSkeleton>
      )}
    </SchermataTestata>
  );
}
