// Chi può entrare (specifica della tappa 3, T3-13): chi ha un ruolo nel gestionale, con email,
// ruolo e la scheda di barbiere collegata (anche per il proprietario che è anche barbiere). Da qui
// si aggiunge una persona o si apre una per cambiarne o toglierne l'accesso. Solo il proprietario:
// l'email dello staff non la vede nessun altro.
import { router } from 'expo-router';
import { View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione } from '@/components/home/sezione';
import { Pulsante } from '@/components/pulsante';
import { GruppoRighe, RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import {
  descrizioneCodice,
  descrizionePersona,
  useAccessi,
  useSoloLettura,
} from '@/lib/gestionale';
import { ColonnaGestionale } from '@/lib/navigazione/colonna-gestionale';
import { SoloProprietario } from '@/lib/ruolo/guardie';
import { metadatiPrivati, useSalone } from '@/lib/salone';
import { useSessione } from '@/lib/sessione';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function ChiPuoEntrare() {
  return (
    <>
      <TitoloPagina titolo="Chi può entrare" />
      <SoloProprietario>
        <ColonnaGestionale testID="accessi">
          <View style={{ gap: tema.spazio.xs }}>
            <Titolo livello="m">Chi può entrare.</Titolo>
            <Testo colore="testoSecondario">
              Per dare l’accesso a un barbiere: si registra nell’app come un cliente e conferma
              l’email, poi tu scrivi qui la sua email.
            </Testo>
          </View>
          <Elenco />
        </ColonnaGestionale>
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
    return accessi.isError ? (
      <ErroreSezione onRiprova={() => void accessi.refetch()} testID="errore-accessi" />
    ) : (
      <GruppoSkeleton etichetta="Caricamento di chi può entrare">
        <View style={{ gap: tema.spazio.s }} testID="attesa-accessi">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    );
  }

  const { persone } = accessi.data;
  return (
    <>
      <View style={{ gap: tema.spazio.s }}>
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
      </View>
      {soloLettura ? (
        <AvvisoInLinea tipo="informazione">
          Senza rete gli accessi si possono solo guardare.
        </AvvisoInLinea>
      ) : null}
      <Pulsante
        titolo="Aggiungi una persona"
        icona="piu"
        disattivato={soloLettura}
        onPress={() => router.push('/salone/persona')}
      />
    </>
  );
}
