// Chi può entrare (specifica della tappa 3, T3-13): chi ha un ruolo nel gestionale, con email,
// ruolo e la scheda di barbiere collegata (anche per il proprietario che è anche barbiere). Da qui
// si aggiunge una persona o si apre una per cambiarne o toglierne l'accesso. Solo il proprietario:
// l'email dello staff non la vede nessun altro.
import { router } from 'expo-router';

import { AttesaPagina } from '@/components/attesa-pagina';
import { AvvisoInLinea } from '@/components/avviso';
import { Intestazione } from '@/components/intestazione';
import { ModuloGestionale } from '@/components/modulo/gestionale';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  descrizioneCodice,
  descrizionePersona,
  useAccessi,
  useSoloLettura,
} from '@/lib/gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati, useSalone } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';

export function generateMetadata() {
  return metadatiPrivati;
}

const titolo = 'Chi può entrare.';
const spiegazione =
  'Per dare l’accesso a un barbiere: si registra nell’app come un cliente e conferma l’email, poi tu scrivi qui la sua email.';

export default function ChiPuoEntrare() {
  return (
    <>
      <TitoloPagina titolo="Chi può entrare" />
      <SoloProprietario>
        <Elenco />
      </SoloProprietario>
    </>
  );
}

function Elenco() {
  const accessi = useAccessi();
  const fuso = useSalone().data?.fuso;
  const soloLettura = useSoloLettura();
  const io = useSessione().sessione?.user.id ?? null;

  if (accessi.data === undefined) {
    return (
      <ModuloGestionale soloTesto={!accessi.isError}>
        <AttesaPagina
          etichetta="Caricamento di chi può entrare"
          titolo={titolo}
          descrizione={spiegazione}
          righe={3}
          testID="attesa-accessi"
          errore={
            accessi.isError && {
              onRiprova: () => void accessi.refetch(),
              testID: 'errore-accessi',
            }
          }
        />
      </ModuloGestionale>
    );
  }

  const { persone } = accessi.data;
  return (
    <ModuloGestionale
      piede={
        <Pulsante
          titolo="Aggiungi persona"
          icona="piu"
          disattivato={soloLettura}
          onPress={() => router.push('/salone/persona')}
        />
      }
    >
      <Intestazione titolo={titolo}>{spiegazione}</Intestazione>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete gli accessi si possono solo guardare.
        </AvvisoInLinea>
      ) : null}
      <GruppoRighe testID="elenco-accessi">
        {persone.map((p, i) => (
          <RigaDiElenco
            key={p.utenteId}
            testID={`persona-${p.utenteId}`}
            titolo={p.utenteId === io ? `${p.nome} (tu)` : p.nome}
            sottotitolo={`${descrizionePersona(p)}\n${descrizioneCodice(p, fuso)}`}
            icona={p.proprietario ? 'scudo' : 'forbici'}
            onPress={() =>
              router.push({ pathname: '/salone/persona', params: { utente: p.utenteId } })
            }
            separatore={i < persone.length - 1}
          />
        ))}
      </GruppoRighe>
    </ModuloGestionale>
  );
}
