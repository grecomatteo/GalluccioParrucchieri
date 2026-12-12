// In cima alla Home. Il cliente collegato: la data di oggi (nel fuso del salone) e "Ciao, Marco".
// Il visitatore: la presentazione pubblica del salone con "Prenota" (decisione SW-02), che è anche
// quello che legge Google e chi apre un link condiviso.
import { router } from 'expo-router';
import { View } from 'react-native';

import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Etichetta, Testo, Titolo } from '@/components/testo';
import { adessoServer } from '@/lib/orologio';
import { ricordaRitorno } from '@/lib/ritorno';
import { dataPerEsteso, partiNelFuso } from '@/lib/salone';
import { tema } from '@/theme';

/** "Ciao, Marco"; senza nome solo "Ciao". */
export function testoSaluto(nome: string | null | undefined): string {
  const pulito = nome?.trim();
  return pulito ? `Ciao, ${pulito}` : 'Ciao';
}

/**
 * La data sopra il saluto, nel fuso del salone e con l'ora del server (un telefono con la data
 * sbagliata non cambia il giorno); null se il fuso non è leggibile.
 */
export function dataDiOggi(fuso: string, adesso: Date = adessoServer()): string | null {
  try {
    return dataPerEsteso(partiNelFuso(adesso, fuso));
  } catch {
    return null;
  }
}

type PropsSaluto = {
  /** undefined mentre si legge il profilo. */
  nome: string | null | undefined;
  /** undefined mentre si leggono i dati del salone. */
  fuso: string | null | undefined;
};

export function SalutoCliente({ nome, fuso }: PropsSaluto) {
  const data = fuso ? dataDiOggi(fuso) : null;
  return (
    <View style={{ gap: tema.spazio.xs }} testID="saluto">
      {fuso === undefined ? (
        <Skeleton larghezza="40%" altezza={tema.spazio.s} />
      ) : data ? (
        <Etichetta>{data}</Etichetta>
      ) : null}
      {nome === undefined ? (
        <GruppoSkeleton etichetta="Caricamento del saluto">
          <Skeleton larghezza="60%" altezza={tema.spazio.xxl} />
        </GruppoSkeleton>
      ) : (
        <Titolo livello="l">{testoSaluto(nome)}</Titolo>
      )}
    </View>
  );
}

// Niente occhiello sopra il titolo (era "Barbiere a <città>"): Matteo non lo vuole (12/12/2026).
// La città resta in "Dove siamo" e nel piè di pagina.
export function PresentazionePubblica() {
  function prenota() {
    // Prenota chiede l'accesso: dopo il benvenuto si torna su Prenota (src/lib/ritorno.ts).
    ricordaRitorno('prenota');
    router.push('/accesso');
  }
  return (
    <View style={{ gap: tema.spazio.m, alignItems: 'flex-start' }} testID="presentazione">
      <Titolo livello="xl">Prenota il tuo taglio.</Titolo>
      <Testo colore="testoSecondario">
        Scegli il servizio, il barbiere e l&apos;orario: vedi solo i posti liberi. Ci vuole meno di
        un minuto.
      </Testo>
      <Pulsante titolo="Prenota" icona="prenota" onPress={prenota} />
    </View>
  );
}
