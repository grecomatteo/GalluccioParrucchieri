// "Notifiche" del profilo (schermata 18 delle anteprime): i due promemoria e la carta piena (si
// spengono), gli avvisi sull'appuntamento (arrivano sempre: T2-11), lo stato del permesso del telefono con il
// collegamento alle impostazioni, "Offerte e sorprese" (dal profilo, stesso comportamento).
// Sul sito niente notifiche push (T2-03): una nota dice dove arrivano i messaggi.
import { Platform, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { ErroreSezione, Sezione } from '@/components/home/sezione';
import { Interruttore } from '@/components/interruttore';
import { StatoDelTelefono } from '@/components/notifiche/stato-telefono';
import { InterruttoriConsensi } from '@/components/profilo/consenso';
import { RigaDiElenco } from '@/components/riga';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo, Titolo } from '@/components/testo';
import { TitoloPagina } from '@/components/titolo-pagina';
import { ColonnaCliente } from '@/lib/navigazione/colonna-cliente';
import { RichiedeAccesso } from '@/lib/navigazione/richiede-accesso';
import {
  testoGiornoPrima,
  titoloPrimaDellInizio,
  useOrePromemoria,
} from '@/lib/notifiche/preferenze';
import { useProfilo, type Profilo } from '@/lib/profilo';
import { profiloNonTrovato } from '@/lib/profilo/azioni';
import { useCambiaPreferenza } from '@/lib/profilo/preferenza';
import { metadatiPrivati } from '@/lib/salone/sito';
import { useSessione } from '@/lib/sessione';
import { tema } from '@/theme';

export function generateMetadata() {
  return metadatiPrivati;
}

export default function NotificheProfilo() {
  return (
    <>
      <TitoloPagina titolo="Notifiche" />
      <RichiedeAccesso scheda="profilo" attesa={<NotificheSkeleton />}>
        <Contenuto />
      </RichiedeAccesso>
    </>
  );
}

function Contenuto() {
  const { sessione } = useSessione();
  const idUtente = sessione?.user.id ?? '';
  const email = sessione?.user.email ?? '';
  const profilo = useProfilo();
  const ore = useOrePromemoria();
  const sulSito = Platform.OS === 'web';

  // Con i dati già in memoria una rilettura fallita non toglie la schermata.
  if (profilo.isError && profilo.data === undefined) {
    return (
      <ColonnaCliente tipo="lettura">
        <ErroreSezione onRiprova={() => void profilo.refetch()} testID="errore-notifiche" />
      </ColonnaCliente>
    );
  }
  if (profilo.data === undefined) return <NotificheSkeleton />;
  const dati = profilo.data;

  return (
    <ColonnaCliente tipo="lettura" testID="notifiche-profilo">
      <Titolo livello="m">Notifiche.</Titolo>
      {sulSito ? (
        <AvvisoInLinea tipo="informazione">
          Sul sito non arrivano notifiche: i promemoria arrivano solo sull’app del telefono. Se non
          la usi, conferme e cambi ti arrivano per email.
        </AvvisoInLinea>
      ) : (
        <StatoDelTelefono
          daChiedere="Le notifiche non sono attive: senza, i promemoria non arrivano."
          negato="Le notifiche sono spente nelle impostazioni del telefono: qui i promemoria non arrivano. Se nessun tuo telefono le riceve, conferme e cambi ti arrivano per email."
        />
      )}

      {dati === null ? <AvvisoInLinea>{profiloNonTrovato}</AvvisoInLinea> : null}
      {dati ? (
        <Sezione titolo="Promemoria">
          {ore.data || ore.isError ? (
            // Senza le ore del salone (errore di rete) i promemoria si scelgono lo stesso.
            <Promemoria
              idUtente={idUtente}
              dati={dati}
              descrizioneGiorno={ore.data ? testoGiornoPrima(ore.data) : 'Sul telefono'}
              titoloOra={ore.data ? titoloPrimaDellInizio(ore.data.minutiPrima) : 'Poco prima'}
            />
          ) : (
            <GruppoSkeleton etichetta="Caricamento dei promemoria">
              <View style={{ gap: tema.spazio.s }}>
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
                ))}
              </View>
            </GruppoSkeleton>
          )}
        </Sezione>
      ) : null}

      <Sezione titolo="Avvisi sul tuo appuntamento">
        <View>
          <RigaDiElenco
            titolo="Conferme, cambi e annullamenti"
            sottotitolo="Anche quando il salone sposta o annulla"
            valore="Sempre"
          />
          <RigaDiElenco
            titolo="Per email"
            sottotitolo={
              email
                ? `A ${email}, se il salone cambia qualcosa o se nessun tuo telefono riceve le notifiche`
                : 'Se il salone cambia qualcosa o se nessun tuo telefono riceve le notifiche'
            }
            separatore={false}
          />
        </View>
      </Sezione>

      {dati ? (
        <Sezione titolo="Dal salone">
          <InterruttoriConsensi idUtente={idUtente} dati={dati} />
        </Sezione>
      ) : null}

      <Testo stile="secondario">
        Gli avvisi sul tuo appuntamento arrivano sempre: servono a non farti venire a vuoto.
      </Testo>
    </ColonnaCliente>
  );
}

function Promemoria({
  idUtente,
  dati,
  descrizioneGiorno,
  titoloOra,
}: {
  idUtente: string;
  dati: Profilo;
  descrizioneGiorno: string;
  titoloOra: string;
}) {
  const { inCorso, avviso, cambia } = useCambiaPreferenza(idUtente);

  return (
    <View>
      <Interruttore
        testID="promemoria-giorno-prima"
        etichetta="Il giorno prima"
        descrizione={descrizioneGiorno}
        acceso={dati.promemoriaGiornoPrima}
        onCambia={(acceso) => void cambia('promemoria_giorno_prima', acceso)}
        disattivato={inCorso}
      />
      <Interruttore
        testID="promemoria-ora-prima"
        etichetta={titoloOra}
        descrizione="Sul telefono"
        acceso={dati.promemoriaOraPrima}
        onCambia={(acceso) => void cambia('promemoria_ora_prima', acceso)}
        disattivato={inCorso}
      />
      <Interruttore
        testID="avviso-premio"
        etichetta="Carta piena"
        descrizione="Quando il tuo sconto è pronto"
        acceso={dati.avvisoPremio}
        onCambia={(acceso) => void cambia('avviso_premio', acceso)}
        disattivato={inCorso}
      />
      {avviso ? <AvvisoInLinea>{avviso}</AvvisoInLinea> : null}
    </View>
  );
}

function NotificheSkeleton() {
  return (
    <ColonnaCliente tipo="lettura">
      <GruppoSkeleton etichetta="Caricamento delle notifiche">
        <View style={{ gap: tema.spazio.s }}>
          <Skeleton larghezza="50%" altezza={tema.spazio.xl} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} altezza={tema.misura.campo} raggio="riga" />
          ))}
        </View>
      </GruppoSkeleton>
    </ColonnaCliente>
  );
}
