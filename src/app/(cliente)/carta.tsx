import { AttesaProssimaVersione, ProssimaVersione } from '@/lib/navigazione/prossima-versione';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';

export default function Carta() {
  return (
    <RichiedeAccesso scheda="carta" attesa={<AttesaProssimaVersione />}>
      <ProssimaVersione scheda="Carta" descrizione="Qui troverai la tua carta fedeltà." />
    </RichiedeAccesso>
  );
}
