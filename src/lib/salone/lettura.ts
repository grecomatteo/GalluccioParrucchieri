// Letture del salone dal database. Ricevono il client, così i test usano un client finto.
// Nessun valore del salone è scritto qui: contatti, orari, barbieri e foto arrivano tutti dal
// database e si cambiano dal gestionale (o dal database finché il gestionale non c'è).
import type { ClientSupabase } from '@/lib/supabase';

import { daRigaAppuntamento, type ProssimoAppuntamento } from './appuntamento';
import { daRigaContatti, type Contatti } from './contatti';
import type { RigaOrario } from './orari';

export type DatiSalone = {
  fuso: string;
  contatti: Contatti;
  /** Righe di `orari_settimanali` senza barbiere: l'orario del salone. */
  orari: RigaOrario[];
};

export type Barbiere = {
  id: string;
  nome: string;
  specialita: string;
  fotoPercorso: string | null;
};

export async function leggiSalone(client: ClientSupabase): Promise<DatiSalone> {
  const [impostazioni, orari] = await Promise.all([
    client
      .from('impostazioni_salone')
      .select(
        'fuso_orario, indirizzo, citta, telefono, whatsapp, instagram, latitudine, longitudine',
      )
      .maybeSingle(),
    client
      .from('orari_settimanali')
      .select('giorno_settimana, inizio, fine')
      .is('barbiere_id', null)
      .order('giorno_settimana')
      .order('inizio'),
  ]);
  if (impostazioni.error) throw impostazioni.error;
  if (orari.error) throw orari.error;
  if (!impostazioni.data) throw new Error('Impostazioni del salone mancanti');
  return {
    fuso: impostazioni.data.fuso_orario,
    contatti: daRigaContatti(impostazioni.data),
    orari: orari.data ?? [],
  };
}

export async function leggiBarbieri(client: ClientSupabase): Promise<Barbiere[]> {
  // Il filtro su `attivo` serve anche se la RLS nasconde già i disattivati ai clienti: il
  // proprietario li vede tutti, ma in Home ci vanno solo quelli attivi.
  const { data, error } = await client
    .from('barbieri')
    .select('id, nome, specialita, foto_percorso')
    .eq('attivo', true)
    .order('ordine')
    .order('nome');
  if (error) throw error;
  return (data ?? [])
    .filter((b) => b.nome.trim().length > 0)
    .map((b) => ({
      id: b.id,
      nome: b.nome.trim(),
      specialita: b.specialita.trim(),
      fotoPercorso: b.foto_percorso,
    }));
}

/** Quanti appuntamenti leggere al massimo: ne basta uno, gli altri coprono righe illeggibili. */
const righeAppuntamenti = 5;

export async function leggiProssimoAppuntamento(
  client: ClientSupabase,
  idUtente: string,
  adesso: Date = new Date(),
): Promise<ProssimoAppuntamento | null> {
  const istante = adesso.toISOString();
  const { data, error } = await client
    .from('appuntamenti')
    .select('id, periodo, prezzo_centesimi, servizi(nome), barbieri(nome)')
    // Il filtro esplicito serve allo staff: la RLS gli fa vedere anche gli appuntamenti altrui.
    .eq('cliente_id', idUtente)
    .eq('stato', 'prenotato')
    // Non ancora finito: il periodo non sta tutto prima di adesso (la fine è esclusa).
    .not('periodo', 'sl', `[${istante},${istante}]`)
    .order('periodo')
    .limit(righeAppuntamenti);
  if (error) throw error;
  for (const riga of data ?? []) {
    const appuntamento = daRigaAppuntamento(riga);
    if (appuntamento && appuntamento.fine > adesso) return appuntamento;
  }
  return null;
}
