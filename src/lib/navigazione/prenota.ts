// Entrare e uscire dalla scheda Prenota quando ci si arriva da una pagina sopra il menu (una foto dei
// lavori, gli appuntamenti): il router apre altre schede sopra quella pagina, con sotto la Home.
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { BackHandler } from 'react-native';

import { tornaIndietro } from './indietro';

/** Torna alla pagina da cui si era partiti; dal menu, alla scheda di prima. */
function tornaDaPrenota(): void {
  if (router.canDismiss()) router.dismiss();
  else tornaIndietro('/');
}

/** La freccia del passo 1; il tasto indietro di Android fa lo stesso. */
export function useTornaDaPrenota(): () => void {
  useFocusEffect(
    useCallback(() => {
      const iscrizione = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!router.canDismiss()) return false;
        router.dismiss();
        return true;
      });
      return () => iscrizione.remove();
    }, []),
  );
  return tornaDaPrenota;
}

/**
 * Toglie un parametro quando si va su un'altra scheda del menu: chi riapre Prenota da lì ricomincia
 * senza la scelta di prima. Una pagina aperta sopra Prenota non lo tocca.
 */
export function useScordaCambiandoScheda(parametro: string): void {
  const navigazione = useNavigation();
  useEffect(() => {
    const schede = navigazione.getParent();
    return schede?.addListener('blur', () => {
      const stato = schede.getState();
      if (stato?.type === 'tab' && stato.routes[stato.index]?.name !== 'prenota') {
        navigazione.setParams({ [parametro]: undefined } as never);
      }
    });
  }, [navigazione, parametro]);
}
