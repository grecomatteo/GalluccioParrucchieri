// "Offerte e sorprese": il consenso alle comunicazioni promozionali (T1-19), spostato
// dal profilo nella schermata "Notifiche" con lo stesso comportamento della tappa 1. La data del
// consenso la scrive il database; l'interruttore mostra il valore salvato, anche se la rilettura
// del profilo dopo non riesce.
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Interruttore } from '@/components/interruttore';
import { Testo } from '@/components/testo';
import { chiaviProfilo, type Profilo } from '@/lib/profilo';
import { cambiaConsenso } from '@/lib/profilo/azioni';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

export function InterruttoreConsenso({ idUtente, dati }: { idUtente: string; dati: Profilo }) {
  const client = useQueryClient();
  const [inCorso, setInCorso] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  // Contro il doppio tocco: lo stato di React arriva al render dopo, un ref subito.
  const occupato = useRef(false);

  async function cambia(acceso: boolean) {
    if (occupato.current) return;
    occupato.current = true;
    setAvviso(null);
    setInCorso(true);
    const esito = await cambiaConsenso(supabase(), idUtente, acceso);
    if (esito.ok) {
      client.setQueryData<Profilo | null>(chiaviProfilo.profilo(idUtente), (vecchio) =>
        vecchio
          ? {
              ...vecchio,
              consensoPromozioni: esito.consensoPromozioni,
              consensoPromozioniIl: esito.consensoPromozioniIl,
            }
          : vecchio,
      );
      void client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    } else setAvviso(esito.messaggio);
    setInCorso(false);
    occupato.current = false;
  }

  return (
    <View>
      <Interruttore
        testID="consenso"
        etichetta="Offerte e sorprese"
        descrizione="Dal salone, via email o notifica. Gli avvisi sugli appuntamenti arrivano comunque."
        acceso={dati.consensoPromozioni}
        onCambia={(acceso) => void cambia(acceso)}
        disattivato={inCorso}
      />
      {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
      <Link
        href="/informativa"
        style={{
          alignSelf: 'flex-start',
          minHeight: tema.misura.areaToccabileMinima,
          justifyContent: 'center',
        }}
      >
        <Testo stile="secondario" colore="oro">
          Come usiamo i tuoi dati
        </Testo>
      </Link>
    </View>
  );
}
