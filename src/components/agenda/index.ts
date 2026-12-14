// Pezzi della griglia dell'agenda del gestionale. La griglia (posizioni, colonne, giorni) è nella
// schermata; qui solo l'aspetto, dai token `agenda` e dai colori del tema.
export {
  altezzaDueRighe,
  aspettoBlocco,
  BloccoAgenda,
  type PropsBloccoAgenda,
  type StatoBlocco,
} from './blocco';
export { altezzaRigaOra, larghezzaOre, RigaOra, type PropsRigaOra } from './riga-ora';
export { ZonaTratteggiata, type PropsZonaTratteggiata } from './zona';
export {
  GrigliaGiorno,
  GrigliaSettimana,
  GrigliaSkeleton,
  riassunto,
  type PropsGrigliaGiorno,
  type PropsGrigliaSettimana,
} from './griglia-giorno';
export { ScorriGiorni } from './scorri-giorni';
export { PilloleBarbieri, TestataAgenda, type PropsTestataAgenda } from './testata-agenda';
export {
  ElencoAgenda,
  ElencoAgendaSkeleton,
  type FiltroElenco,
  type LetturaAnnullati,
  type PropsElencoAgenda,
} from './elenco-agenda';
export {
  DettaglioAgenda,
  DettaglioAgendaSkeleton,
  type PropsDettaglioAgenda,
} from './dettaglio-appuntamento';
export { ChiViene, type PropsChiViene, type SceltaChi } from './chi-viene';
export { NuovoAppuntamento, type PropsNuovoAppuntamento } from './nuovo-appuntamento';
export { diametroPulsanteNuovo, PulsanteNuovo, type PropsPulsanteNuovo } from './pulsante-nuovo';
