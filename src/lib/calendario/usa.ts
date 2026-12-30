// "Aggiungi al calendario" dentro una schermata: evento dall'appuntamento, blocco contro i doppi
// tocchi e testo dell'esito. Lo usano la conferma della prenotazione e il dettaglio
// dell'appuntamento.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { aggiungiAlCalendario, eventoDaAppuntamento, type EsitoCalendario } from '@/lib/calendario';
import { indirizzoCompleto, nomeSalone, type Contatti } from '@/lib/salone';

/**
 * Cosa dire dopo "Aggiungi al calendario". Sul telefono, con "fatto" e "annullato" niente: il
 * cliente ha appena visto il modulo del sistema. Sul sito lo scarico non si vede sempre: si dice.
 */
export function testoEsito(esito: EsitoCalendario, piattaforma: string): string | undefined {
  const sito = piattaforma === 'web';
  switch (esito) {
    case 'negato':
      return 'Per aggiungerlo, consenti all’app di usare il calendario nelle Impostazioni.';
    case 'errore':
      return sito
        ? 'Non riusciamo a scaricare il file del calendario.'
        : 'Non riusciamo ad aprire il calendario del telefono.';
    case 'fatto':
      return sito
        ? 'File scaricato: aprilo per aggiungere l’appuntamento al calendario.'
        : undefined;
    default:
      return undefined;
  }
}

/** Dopo un secondo il pulsante risponde di nuovo, anche se il modulo del sistema non ha risposto. */
export const bloccoCalendario = 1000;

type DatiEvento = {
  id: string;
  servizio: string;
  barbiere: string;
  inizio: Date;
  fine: Date;
};

/**
 * `fuso` può mancare finché le regole del salone non arrivano: allora il tocco non fa nulla.
 * `annuncia`: falso se la schermata mostra l'esito in un `AvvisoInLinea`, che si annuncia da solo
 * (altrimenti VoiceOver lo leggerebbe due volte).
 */
export function useAggiungiAlCalendario(
  fuso: string | undefined,
  contatti: Contatti | null,
  { annuncia = true }: { annuncia?: boolean } = {},
) {
  const [esito, setEsito] = useState<EsitoCalendario | null>(null);
  const inCorso = useRef(false);
  const avviso = esito ? testoEsito(esito, Platform.OS) : undefined;

  // iPhone non legge da solo una zona che cambia.
  useEffect(() => {
    if (annuncia && avviso && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(avviso);
    }
  }, [annuncia, avviso]);

  const aggiungi = useCallback(
    async (a: DatiEvento) => {
      // Due tocchi veloci aprirebbero due moduli (o scaricherebbero due file). Il blocco dura al
      // massimo un secondo: su iPhone il modulo chiuso trascinandolo giù può non rispondere mai,
      // e il pulsante non deve restare fermo per sempre. Nessuna attesa sul pulsante per lo
      // stesso motivo: il modulo del sistema è già il riscontro.
      if (inCorso.current || !fuso) return;
      inCorso.current = true;
      const sblocca = setTimeout(() => {
        inCorso.current = false;
      }, bloccoCalendario);
      setEsito(null);
      const evento = eventoDaAppuntamento({
        ...a,
        salone: nomeSalone,
        indirizzo: contatti ? indirizzoCompleto(contatti) : null,
      });
      try {
        setEsito(await aggiungiAlCalendario(evento, fuso));
      } finally {
        clearTimeout(sblocca);
        inCorso.current = false;
      }
    },
    [contatti, fuso],
  );

  return { aggiungi, esito, avviso };
}
