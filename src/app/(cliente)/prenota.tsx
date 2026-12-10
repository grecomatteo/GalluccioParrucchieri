import { AttesaProssimaVersione, ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';

export default function Prenota() {
  return (
    <RichiedeAccesso scheda="prenota" attesa={<AttesaProssimaVersione />}>
      <ProssimaVersione
        scheda="Prenota"
        descrizione="Qui sceglierai servizio, barbiere e orario."
      />
    </RichiedeAccesso>
  );
}
