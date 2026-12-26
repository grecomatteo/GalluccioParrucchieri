// Il profilo dell'account collegato (`profili`), condiviso tra il saluto della Home e il profilo.
// La chiave ha l'id dell'account: un account non legge mai la voce di un altro.
import { useQuery } from '@tanstack/react-query';

import { useSessione } from '@/lib/sessione';
import { supabase, type ClientSupabase } from '@/lib/supabase';

export type Profilo = {
  nome: string;
  cognome: string;
  /** AAAA-MM-GG. */
  dataNascita: string | null;
  telefono: string | null;
  consensoPromozioni: boolean;
  consensoPromozioniIl: string | null;
  /** Il secondo consenso, facoltativo: avvisi scelti guardando gli appuntamenti (T5-01). */
  consensoAbitudini: boolean;
  consensoAbitudiniIl: string | null;
  /** Promemoria del giorno prima e di poco prima, accesi di partenza (schermata "Notifiche"). */
  promemoriaGiornoPrima: boolean;
  promemoriaOraPrima: boolean;
  /** Un messaggio quando la carta fedeltà è piena. */
  avvisoPremio: boolean;
  /** Solo per lo staff ("Il mio account"): avvisi quando un cliente prenota, sposta o disdice. */
  avvisiStaffPrenotazioni: boolean;
  avvisiStaffModifiche: boolean;
  /** Solo per il proprietario: la sera, se resta qualcuno da confermare. */
  avvisiStaffFineGiornata: boolean;
  creatoIl: string;
};

export const chiaviProfilo = {
  tutti: ['profilo'] as const,
  profilo: (idUtente: string) => ['profilo', idUtente] as const,
};

/** null se l'account non ha un profilo (per esempio uno dello staff creato a mano). */
export async function leggiProfilo(
  client: ClientSupabase,
  idUtente: string,
): Promise<Profilo | null> {
  const { data, error } = await client
    .from('profili')
    .select(
      'nome, cognome, data_nascita, telefono, consenso_promozioni, consenso_promozioni_il, consenso_abitudini, consenso_abitudini_il, promemoria_giorno_prima, promemoria_ora_prima, avviso_premio, avvisi_staff_prenotazioni, avvisi_staff_modifiche, avvisi_staff_fine_giornata, creato_il',
    )
    .eq('id', idUtente)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    nome: data.nome.trim(),
    cognome: data.cognome.trim(),
    dataNascita: data.data_nascita,
    telefono: data.telefono,
    consensoPromozioni: data.consenso_promozioni,
    consensoPromozioniIl: data.consenso_promozioni_il,
    consensoAbitudini: data.consenso_abitudini,
    consensoAbitudiniIl: data.consenso_abitudini_il,
    promemoriaGiornoPrima: data.promemoria_giorno_prima,
    promemoriaOraPrima: data.promemoria_ora_prima,
    avvisoPremio: data.avviso_premio,
    avvisiStaffPrenotazioni: data.avvisi_staff_prenotazioni,
    avvisiStaffModifiche: data.avvisi_staff_modifiche,
    avvisiStaffFineGiornata: data.avvisi_staff_fine_giornata,
    creatoIl: data.creato_il,
  };
}

export function useProfilo() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? null;
  return useQuery({
    queryKey: chiaviProfilo.profilo(idUtente ?? ''),
    queryFn: () => leggiProfilo(supabase(), idUtente as string),
    enabled: idUtente !== null,
  });
}
