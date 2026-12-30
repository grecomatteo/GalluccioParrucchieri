// Schermata di un passo della prenotazione (schermate 10 e 11): `SchermataTestata` con
// "Passo N di 2", i trattini dei passi, il titolo grande e il contenuto che scorre. Il `piede` (il
// pulsante "Continua" o la barra di riepilogo) galleggia in basso. Sul telefono, durante i passi, il menu in basso
// non c'è (src/lib/navigazione/menu-cliente.tsx): è un percorso con un inizio e una fine.
import type { ReactNode } from 'react';

import { AvanzamentoPassi } from '@/components/avanzamento-passi';
import { RigaSelezionabileSkeleton } from '@/components/riga-selezionabile';
import { GruppoSkeleton } from '@/components/skeleton';
import { SchermataTestata } from '@/components/schermata-testata';
import { tornaIndietro } from '@/lib/navigazione/indietro';
import { tema } from '@/theme';

export const passiPrenotazione = 2;

export type PropsSchermataPasso = {
  passo: number;
  /** "Cosa facciamo?": il punto interrogativo lo colora il `Titolo`. */
  titolo: string;
  onIndietro: () => void;
  children: ReactNode;
  piede?: ReactNode;
  testID?: string;
  /**
   * Al posto di "Passo N di 2" e dei trattini: lo spostamento usa il passo 2 da solo ("Sposta
   * l'appuntamento"), senza un percorso a passi.
   */
  etichetta?: string;
};

export function SchermataPasso({
  passo,
  titolo,
  onIndietro,
  children,
  piede,
  testID,
  etichetta,
}: PropsSchermataPasso) {
  return (
    <SchermataTestata
      testID={testID}
      etichetta={etichetta ?? `Passo ${passo} di ${passiPrenotazione}`}
      onIndietro={onIndietro}
      sottoLaTestata={
        etichetta ? undefined : <AvanzamentoPassi passo={passo} totale={passiPrenotazione} />
      }
      titolo={titolo}
      livello="l"
      piede={piede}
    >
      {children}
    </SchermataTestata>
  );
}

/** Mentre si legge la sessione salvata: testata, titolo e righe vuote, mai una schermata bianca. */
export function SchermataPassoSkeleton({
  passo,
  titolo,
  etichetta,
  onIndietro = () => tornaIndietro('/'),
}: {
  passo: number;
  titolo: string;
  etichetta?: string;
  onIndietro?: () => void;
}) {
  return (
    <SchermataPasso passo={passo} titolo={titolo} etichetta={etichetta} onIndietro={onIndietro}>
      <GruppoSkeleton etichetta="Caricamento" style={{ gap: tema.spazio.s }}>
        {[0, 1, 2].map((i) => (
          <RigaSelezionabileSkeleton key={i} />
        ))}
      </GruppoSkeleton>
    </SchermataPasso>
  );
}
