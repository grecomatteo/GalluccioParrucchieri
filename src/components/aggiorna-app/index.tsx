// "Aggiorna l'app": quando la versione scaricata dallo store è più vecchia di quella che il server
// accetta ancora (0100). Prende il posto di tutte le schermate. Nel dubbio non si blocca nessuno:
// serve una risposta del server arrivata adesso, non la copia sul telefono, quindi senza rete si entra.
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { Intestazione } from '@/components/intestazione';
import { SchermataModulo } from '@/components/modulo';
import { Pulsante } from '@/components/pulsante';
import { collegamentiContatti, useSalone } from '@/lib/salone';
import { sottoIlMinimo, versioneNativa } from '@/lib/versione';

const apertaIl = Date.now();

export function ControlloVersione({ children }: { children: ReactNode }) {
  const salone = useSalone();
  const versione = salone.data?.versione;
  // La copia sul telefono ha una data più vecchia dell'apertura (src/lib/salone/index.ts).
  const dalServer = salone.dataUpdatedAt >= apertaIl;
  const daAggiornare =
    dalServer && versione != null && sottoIlMinimo(versioneNativa(), versione.minima);

  // Il minimo può essere stato abbassato: chi torna sull'app non deve restare fuori.
  const { refetch } = salone;
  useEffect(() => {
    if (!daAggiornare) return;
    const ascolto = AppState.addEventListener('change', (stato) => {
      if (stato === 'active') void refetch();
    });
    return () => ascolto.remove();
  }, [daAggiornare, refetch]);

  if (!daAggiornare) return children;
  const telefono = salone.data
    ? collegamentiContatti(salone.data.contatti, Platform.OS).telefono
    : null;
  return <AggiornaApp store={versione.store} telefono={telefono ?? null} />;
}

export function AggiornaApp({ store, telefono }: { store: string; telefono: string | null }) {
  const [errore, setErrore] = useState<string | null>(null);
  const [nomeStore, doveCercare] =
    Platform.OS === 'ios' ? ['App Store', 'nell’App Store'] : ['Play Store', 'nel Play Store'];

  async function apri(indirizzo: string, seNonRiesce: string) {
    setErrore(null);
    await Linking.openURL(indirizzo).catch(() => setErrore(seNonRiesce));
  }

  return (
    <SchermataModulo
      soloTesto
      messaggio={errore ? <AvvisoInLinea>{errore}</AvvisoInLinea> : null}
      piede={
        <>
          <Pulsante
            titolo="Aggiorna"
            etichetta={`Aggiorna, apre ${nomeStore}`}
            onPress={() =>
              void apri(store, `Non si è aperto. Cerca "Galluccio Parrucchieri" ${doveCercare}.`)
            }
          />
          {telefono ? (
            <Pulsante
              titolo="Chiama il salone"
              variante="secondario"
              icona="telefono"
              onPress={() =>
                void apri(telefono, `Non si è aperto. Il numero è ${telefono.slice(4)}.`)
              }
            />
          ) : null}
        </>
      }
    >
      <Intestazione titolo="Aggiorna l’app." livello="l">
        Questa versione non funziona più con il salone. Quella nuova è gratis e ci vuole un minuto:
        i tuoi appuntamenti e la carta restano dove sono.
      </Intestazione>
    </SchermataModulo>
  );
}
