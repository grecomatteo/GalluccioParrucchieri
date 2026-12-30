// Una pagina che non ha ancora i suoi dati: il titolo vero, se si sa già, e sotto la sagoma di quello
// che arriva; se la lettura non riesce, "Riprova" al posto della sagoma. Così il titolo non compare
// dopo e la pagina non si sposta quando arrivano i dati. Sta dentro la stessa colonna della pagina
// (`ModuloGestionale`, `SchermataModulo`, `ColonnaCliente`).
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { ErroreSezione } from '@/components/errore-sezione';
import { Intestazione } from '@/components/intestazione';
import { GruppoSkeleton, Skeleton, SkeletonTitolo } from '@/components/skeleton';
import { tema } from '@/theme';

export type PropsAttesaPagina = {
  /** Per lo screen reader: "Caricamento dei servizi". */
  etichetta: string;
  /** Lo stesso della pagina ("Servizi e prezzi."). Senza, la sua sagoma: è il nome di una cosa da leggere. */
  titolo?: string;
  /** La frase sotto il titolo; `true` se c'è ma dipende dai dati. */
  descrizione?: string | boolean;
  /** Quanti campi da compilare. */
  campi?: number;
  /** Quante righe di elenco. */
  righe?: number;
  altezzaRiga?: number;
  /** Quello che sta prima di campi e righe e ha una forma sua: una foto, le pillole. */
  children?: ReactNode;
  testID?: string;
  /** La lettura non è riuscita: al posto della sagoma "Riprova". */
  errore?: { onRiprova: () => void; testID?: string } | null | false;
};

export function AttesaPagina({
  etichetta,
  titolo,
  descrizione = false,
  campi = 0,
  righe = 0,
  altezzaRiga = tema.misura.campo,
  children,
  testID,
  errore,
}: PropsAttesaPagina) {
  const testa = titolo ? (
    <Intestazione titolo={titolo}>
      {typeof descrizione === 'string' ? descrizione : null}
    </Intestazione>
  ) : null;
  if (errore) {
    return (
      <>
        {testa}
        <ErroreSezione {...errore} />
      </>
    );
  }
  const frase = descrizione === true ? <Skeleton larghezza="90%" altezza={tema.spazio.m} /> : null;
  return (
    <>
      {testa}
      <GruppoSkeleton etichetta={etichetta}>
        <View testID={testID} style={{ gap: tema.spazio.m }}>
          {testa ? (
            frase
          ) : (
            <View style={{ gap: tema.spazio.xs }}>
              <SkeletonTitolo />
              {frase}
            </View>
          )}
          {children}
          {Array.from({ length: campi }, (_, i) => (
            <Skeleton key={i} altezza={tema.misura.campo} />
          ))}
          {righe > 0 ? (
            <View style={{ gap: tema.spazio.xs }}>
              {Array.from({ length: righe }, (_, i) => (
                <Skeleton key={i} altezza={altezzaRiga} raggio="riga" />
              ))}
            </View>
          ) : null}
        </View>
      </GruppoSkeleton>
    </>
  );
}
