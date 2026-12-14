// Servizi e prezzi (schermata 36, specifica della tappa 3): l'elenco riordinabile. Solo il
// proprietario. Il contenuto è in src/components/salone/elenco-servizi.tsx.
import { ElencoServizi } from '@/components/salone/elenco-servizi';
import { TitoloPagina } from '@/components/titolo-pagina';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati } from '@/lib/salone';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ServiziSalone() {
  return (
    <>
      <TitoloPagina titolo="Servizi e prezzi" />
      <SoloProprietario>
        <ElencoServizi />
      </SoloProprietario>
    </>
  );
}
