// Sotto la carta girata, con uno sconto pronto: il codice da dettare se il QR non si legge, quanto
// vale ancora e, se il codice non c'è, che cosa fare.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';

import { Pulsante } from '@/components/pulsante';
import { GruppoSkeleton, Skeleton } from '@/components/skeleton';
import { Testo } from '@/components/testo';
import { minutiESecondi } from '@/lib/accesso/attesa';
import { codiceAGruppi, codiceLetteraPerLettera, type StatoCodice } from '@/lib/carta';
import { tema } from '@/theme';

import { QrSconto } from './qr';

type Props = {
  stato: StatoCodice;
  onRiprova: () => void;
  /** Il QR non sta sulla carta (schermi strettissimi): si mostra qui. */
  conQr: boolean;
};

const altezzaCodice = tema.testo.titoloS.stile.fontSize ?? tema.spazio.xl;
const altezzaTempo = tema.testo.secondario.stile.lineHeight ?? tema.spazio.l;

/** Il browser annuncia da sé una zona che cambia; sul telefono ci pensa `useAnnuncioCodice`. */
const daSolo = Platform.OS === 'web' ? 'polite' : 'none';

type SenzaCodice = Extract<StatoCodice, { tipo: 'errore' | 'fermo' }>;

function percheManca(stato: SenzaCodice): string {
  if (stato.tipo === 'fermo') return 'Il codice è scaduto.';
  return stato.rete
    ? 'Serve la rete per mostrare il codice.'
    : 'Non riusciamo a mostrare il codice.';
}

/**
 * Dice allo screen reader del telefono il codice nuovo o perché non c'è, una volta sola: un rinnovo
 * che ridà lo stesso codice (in salone l'hanno appena letto) o il tablet girato non lo ripetono. Va
 * chiamata dove non ci si rimonta. `null` con la carta sul fronte: rigirandola si riparte.
 */
export function useAnnuncioCodice(stato: StatoCodice | null): void {
  const detto = useRef<string | null>(null);
  const tipo = stato?.tipo ?? null;
  const testo =
    stato === null || stato.tipo === 'attesa'
      ? null
      : stato.tipo === 'pronto'
        ? codiceLetteraPerLettera(stato.codice)
        : percheManca(stato);
  useEffect(() => {
    if (tipo === null) detto.current = null;
    if (testo === null || testo === detto.current) return;
    detto.current = testo;
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(testo);
  }, [tipo, testo]);
}

export function CodiceSconto({ stato, onRiprova, conQr }: Props) {
  if (stato.tipo === 'pronto') {
    return (
      <View testID="codice-sconto" style={{ gap: tema.spazio.xs, alignItems: 'flex-start' }}>
        {conQr && <QrSconto codice={stato.codice} lato={tema.cartaFedelta.qr} />}
        <Codice codice={stato.codice} />
        <TempoCheResta scadeIl={stato.scadeIl} />
      </View>
    );
  }
  if (stato.tipo === 'attesa') {
    return (
      <GruppoSkeleton etichetta="Caricamento del codice" style={{ gap: tema.spazio.xs }}>
        {conQr && <Skeleton altezza={tema.cartaFedelta.qr} larghezza={tema.cartaFedelta.qr} />}
        <Skeleton altezza={altezzaCodice} larghezza="50%" />
        <Skeleton altezza={altezzaTempo} larghezza="35%" />
      </GruppoSkeleton>
    );
  }
  const fermo = stato.tipo === 'fermo';
  return (
    <View testID="codice-assente" style={{ gap: tema.spazio.s, alignItems: 'flex-start' }}>
      <Testo accessibilityLiveRegion={daSolo}>{percheManca(stato)}</Testo>
      <Pulsante
        titolo={fermo ? 'Mostra di nuovo' : 'Riprova'}
        variante="secondario"
        onPress={onRiprova}
      />
    </View>
  );
}

function Codice({ codice }: { codice: string }) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={codiceLetteraPerLettera(codice)}
      accessibilityLiveRegion={daSolo}
    >
      <Testo stile="titoloS" testID="codice">
        {codiceAGruppi(codice)}
      </Testo>
    </View>
  );
}

/** Da solo, così ogni secondo si ridisegna questa riga e non la carta. Non si annuncia. */
function TempoCheResta({ scadeIl }: { scadeIl: number }) {
  const [adesso, setAdesso] = useState(() => Date.now());
  useEffect(() => {
    const tic = setInterval(() => setAdesso(Date.now()), 1000);
    return () => clearInterval(tic);
  }, []);
  return (
    <Testo stile="secondario" colore="testoSecondario" testID="codice-tempo">
      {`Vale ancora ${minutiESecondi(Math.ceil((scadeIl - adesso) / 1000))}`}
    </Testo>
  );
}
