// Gli interruttori delle notifiche, per il cliente ("Notifiche") e per lo staff ("Il mio account").
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import type { CampoPreferenza } from '@/lib/notifiche/preferenze';
import { supabase } from '@/lib/supabase';

import { cambiaPromemoria } from './azioni';
import { chiaviProfilo, type Profilo } from './index';

const nelProfilo = {
  promemoria_giorno_prima: 'promemoriaGiornoPrima',
  promemoria_ora_prima: 'promemoriaOraPrima',
  avviso_premio: 'avvisoPremio',
  avvisi_staff_prenotazioni: 'avvisiStaffPrenotazioni',
  avvisi_staff_modifiche: 'avvisiStaffModifiche',
  avvisi_staff_fine_giornata: 'avvisiStaffFineGiornata',
} as const satisfies Record<CampoPreferenza, keyof Profilo>;

/**
 * Un salvataggio alla volta: due tocchi veloci, anche su due interruttori, non si accavallano.
 * L'interruttore mostra il valore restituito dal database.
 */
export function useCambiaPreferenza(idUtente: string) {
  const client = useQueryClient();
  const [inCorso, setInCorso] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const occupato = useRef(false);

  async function cambia(campo: CampoPreferenza, acceso: boolean) {
    if (occupato.current) return;
    occupato.current = true;
    setAvviso(null);
    setInCorso(true);
    const esito = await cambiaPromemoria(supabase(), idUtente, campo, acceso);
    if (esito.ok) {
      client.setQueryData<Profilo | null>(
        chiaviProfilo.profilo(idUtente),
        (vecchio) => vecchio && { ...vecchio, [nelProfilo[campo]]: esito.acceso },
      );
      void client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    } else setAvviso(esito.messaggio);
    setInCorso(false);
    occupato.current = false;
  }

  return { inCorso, avviso, cambia };
}
