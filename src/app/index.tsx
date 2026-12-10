// Pagina iniziale provvisoria: porta all'accesso o al profilo finché non arriva la home vera.
import { router } from 'expo-router';

import { Pulsante, Schermata } from '@/components/segnaposto';
import { useSessione } from '@/lib/sessione';

export default function Index() {
  const { sessione } = useSessione();

  return (
    <Schermata titolo="Galluccio Parrucchieri">
      <Pulsante
        testo={sessione ? 'Profilo' : 'Accedi'}
        onPress={() => router.push(sessione ? '/profilo' : '/accesso')}
      />
    </Schermata>
  );
}
