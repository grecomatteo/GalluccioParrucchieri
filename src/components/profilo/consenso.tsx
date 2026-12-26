// I due consensi facoltativi della schermata "Notifiche": "Offerte e sorprese" (T1-19) e, quando è
// acceso, "Avvisi in base ai tuoi appuntamenti" (T5-01), che senza il primo non esiste. Testi e
// versioni in src/lib/consensi/testi.ts. La data la scrive il database; gli interruttori mostrano il
// valore salvato, anche se la rilettura del profilo dopo non riesce.
import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Interruttore } from '@/components/interruttore';
import { Testo } from '@/components/testo';
import { testoAbitudini, testoPromozioni, type Consenso } from '@/lib/consensi/testi';
import { chiaviProfilo, type Profilo } from '@/lib/profilo';
import { cambiaConsenso } from '@/lib/profilo/azioni';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

export function InterruttoriConsensi({ idUtente, dati }: { idUtente: string; dati: Profilo }) {
  const client = useQueryClient();
  const [inCorso, setInCorso] = useState(false);
  const [avviso, setAvviso] = useState<string | null>(null);
  const [spentoAnche, setSpentoAnche] = useState(false);
  // Contro il doppio tocco: lo stato di React arriva al render dopo, un ref subito.
  const occupato = useRef(false);

  async function cambia(quale: Consenso, acceso: boolean) {
    if (occupato.current) return;
    occupato.current = true;
    const abitudiniPrima = dati.consensoAbitudini;
    setAvviso(null);
    setSpentoAnche(false);
    setInCorso(true);
    const esito = await cambiaConsenso(supabase(), quale, acceso);
    if (esito.ok) {
      client.setQueryData<Profilo | null>(chiaviProfilo.profilo(idUtente), (vecchio) =>
        vecchio ? { ...vecchio, ...esito.consensi } : vecchio,
      );
      setSpentoAnche(quale === 'promozioni' && abitudiniPrima && !esito.consensi.consensoAbitudini);
    } else setAvviso(esito.messaggio);
    // Anche dopo un errore: il salone o un altro telefono possono averli cambiati nel frattempo.
    void client.invalidateQueries({ queryKey: chiaviProfilo.profilo(idUtente) });
    setInCorso(false);
    occupato.current = false;
  }

  return (
    <View>
      <Interruttore
        testID="consenso"
        etichetta={testoPromozioni.etichetta}
        descrizione={testoPromozioni.descrizione}
        acceso={dati.consensoPromozioni}
        onCambia={(acceso) => void cambia('promozioni', acceso)}
        disattivato={inCorso}
      />
      {dati.consensoPromozioni ? (
        <Interruttore
          testID="consenso-abitudini"
          etichetta={testoAbitudini.etichetta}
          descrizione={testoAbitudini.descrizione}
          acceso={dati.consensoAbitudini}
          onCambia={(acceso) => void cambia('abitudini', acceso)}
          disattivato={inCorso}
        />
      ) : null}
      {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
      {spentoAnche ? (
        <AvvisoInLinea tipo="informazione">
          {`Abbiamo spento anche “${testoAbitudini.etichetta}”.`}
        </AvvisoInLinea>
      ) : null}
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
