// Lo stato del permesso delle notifiche sul telefono, con "Attiva le notifiche" o il collegamento
// alle impostazioni: nel profilo del cliente ("Notifiche") e in "Il mio account" dello staff.
// Sul sito non si usa (niente notifiche push, T2-03).
import { useRef, useState } from 'react';
import { Linking, View } from 'react-native';

import { AvvisoInLinea } from '@/components/avviso';
import { AzioneTesto } from '@/components/azione-testo';
import { Pulsante } from '@/components/pulsante';
import { Testo } from '@/components/testo';
import { useStatoPermesso } from '@/lib/notifiche/permesso';
import { chiediPermesso, registraTelefono } from '@/lib/notifiche/telefono';
import { supabase } from '@/lib/supabase';
import { tema } from '@/theme';

/**
 * Lo stato del permesso del telefono: niente se è dato, altrimenti cosa succede e cosa fare. I testi
 * dicono cosa non arriva a chi guarda (promemoria al cliente, avvisi allo staff).
 */
export function StatoDelTelefono({ daChiedere, negato }: { daChiedere: string; negato: string }) {
  const { stato, aggiorna } = useStatoPermesso();
  const [chiedendo, setChiedendo] = useState(false);
  const [nonRegistrato, setNonRegistrato] = useState(false);
  const occupato = useRef(false);

  async function attiva() {
    if (occupato.current) return;
    occupato.current = true;
    setChiedendo(true);
    setNonRegistrato(false);
    const nuovo = await chiediPermesso();
    // Si aspetta la registrazione: "attive" deve voler dire che il server conosce il telefono.
    if (nuovo === 'concesso') {
      const esito = await registraTelefono(supabase());
      setNonRegistrato(esito !== 'registrato');
    }
    aggiorna(nuovo);
    setChiedendo(false);
    occupato.current = false;
  }

  if (stato === 'concesso' && nonRegistrato) {
    return (
      <AvvisoInLinea>
        Permesso dato, ma il telefono non si è registrato: ci riproviamo quando riapri l’app.
      </AvvisoInLinea>
    );
  }
  if (stato === undefined || stato === 'concesso') return null;
  if (stato === 'da_chiedere') {
    return (
      <View style={{ gap: tema.spazio.s }} testID="permesso-da-chiedere">
        <Testo colore="testoSecondario">{daChiedere}</Testo>
        <Pulsante
          titolo="Attiva le notifiche"
          variante="secondario"
          inCaricamento={chiedendo}
          onPress={() => void attiva()}
          testID="attiva-notifiche"
        />
      </View>
    );
  }
  return (
    <View style={{ gap: tema.spazio.xs }} testID="permesso-negato">
      <AvvisoInLinea tipo="informazione">{negato}</AvvisoInLinea>
      <AzioneTesto
        titolo="Apri le impostazioni"
        colore="oro"
        aFilo="sinistra"
        onPress={() => void Linking.openSettings().catch(() => undefined)}
        testID="apri-impostazioni"
      />
    </View>
  );
}
