// Le schermate dei clienti aperte da un'altra scheda del menu (dettaglio di un appuntamento, fine
// giornata): sotto c'è sempre l'elenco, così "indietro" e la scheda Clienti portano lì.
import { router } from 'expo-router';

export function apriScheda(id: string): void {
  router.push({ pathname: '/clienti/[id]', params: { id } }, { withAnchor: true });
}
