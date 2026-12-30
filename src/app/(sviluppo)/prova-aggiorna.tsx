// "Aggiorna l'app" da sola: sul sito non compare mai e sul telefono solo sotto la versione minima.
// Solo in sviluppo, come il catalogo.
import { AggiornaApp } from '@/components/aggiorna-app';
import { TitoloPagina } from '@/components/titolo-pagina';

export default function ProvaAggiorna() {
  return (
    <>
      <TitoloPagina titolo="Prova di Aggiorna l’app" />
      <AggiornaApp store="https://play.google.com/store" telefono="tel:+390810000000" />
    </>
  );
}
