// Letture del salone dal database. Ricevono il client, così i test usano un client finto.
// Nessun valore del salone è scritto qui: contatti, orari, barbieri e foto arrivano tutti dal
// database e si cambiano dal gestionale (o dal database finché il gestionale non c'è).
import { adessoServer } from '@/lib/orologio';
import { daRigaVersioni, type VersioneMinima } from '@/lib/versione';
import type { ClientSupabase } from '@/lib/supabase';

import { daRigaAppuntamento, type ProssimoAppuntamento } from './appuntamento';
import { daRigaContatti, type Contatti } from './contatti';
import type { RigaOrario } from './orari';

export type DatiSalone = {
  fuso: string;
  contatti: Contatti;
  /**
   * L'orario del salone dei prossimi sette giorni da oggi, uno per giorno della settimana, con i
   * periodi di orario già applicati (Natale, estate): lo calcola `orari_salone` nel database.
   */
  orari: RigaOrario[];
  /** La versione dell'app più vecchia che il server accetta ancora su questo telefono (0100). */
  versione?: VersioneMinima | null;
};

export type Barbiere = {
  id: string;
  nome: string;
  fotoPercorso: string | null;
};

export async function leggiSalone(client: ClientSupabase): Promise<DatiSalone> {
  const [impostazioni, orari] = await Promise.all([
    client
      .from('impostazioni_salone')
      .select(
        'fuso_orario, indirizzo, citta, telefono, whatsapp, instagram, latitudine, longitudine, ios_versione_minima, ios_store, android_versione_minima, android_store',
      )
      .maybeSingle(),
    client.rpc('orari_salone'),
  ]);
  if (impostazioni.error) throw impostazioni.error;
  if (orari.error) throw orari.error;
  if (!impostazioni.data) throw new Error('Impostazioni del salone mancanti');
  return {
    fuso: impostazioni.data.fuso_orario,
    contatti: daRigaContatti(impostazioni.data),
    versione: daRigaVersioni(impostazioni.data),
    orari: (orari.data ?? []).map(({ giorno_settimana, inizio, fine }) => ({
      giorno_settimana,
      inizio,
      fine,
    })),
  };
}

export async function leggiBarbieri(client: ClientSupabase): Promise<Barbiere[]> {
  // Il filtro su `attivo` serve anche se la RLS nasconde già i disattivati ai clienti: il
  // proprietario li vede tutti, ma in Home ci vanno solo quelli attivi.
  const { data, error } = await client
    .from('barbieri')
    .select('id, nome, foto_percorso')
    .eq('attivo', true)
    .order('ordine')
    .order('nome');
  if (error) throw error;
  return (data ?? [])
    .filter((b) => b.nome.trim().length > 0)
    .map((b) => ({
      id: b.id,
      nome: b.nome.trim(),
      fotoPercorso: b.foto_percorso,
    }));
}

/** Quanti appuntamenti leggere al massimo: ne basta uno, gli altri coprono righe illeggibili. */
const righeAppuntamenti = 5;

export async function leggiProssimoAppuntamento(
  client: ClientSupabase,
  idUtente: string,
  // L'ora del server, come il resto dell'app: con il telefono indietro un appuntamento finito
  // resterebbe in Home.
  adesso: Date = adessoServer(),
): Promise<ProssimoAppuntamento | null> {
  const istante = adesso.toISOString();
  const { data, error } = await client
    .from('appuntamenti')
    .select('id, periodo, prezzo_centesimi, servizi(nome, attivo), barbieri(nome)')
    // Il filtro esplicito serve allo staff: la RLS gli fa vedere anche gli appuntamenti altrui.
    .eq('cliente_id', idUtente)
    .eq('stato', 'prenotato')
    // Non ancora finito: il periodo non sta tutto prima di adesso (la fine è esclusa).
    .not('periodo', 'sl', `[${istante},${istante}]`)
    .order('periodo')
    .limit(righeAppuntamenti);
  if (error) throw error;
  const righe = data ?? [];
  let leggibili = 0;
  for (const riga of righe) {
    const appuntamento = daRigaAppuntamento(riga);
    if (!appuntamento) continue;
    leggibili += 1;
    if (appuntamento.fine > adesso) return appuntamento;
  }
  // Righe che arrivano ma nessuna si legge: è un guasto (schema cambiato, dati rovinati), non
  // "nessun appuntamento". La card mostra l'errore invece di sparire in silenzio.
  if (righe.length > 0 && leggibili === 0) throw new Error('appuntamenti illeggibili');
  return null;
}
