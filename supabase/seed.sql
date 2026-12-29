-- Dati SOLO per lo sviluppo locale e la prova (npm run db:reset li ricarica). Non vanno mai in
-- produzione: lì si inseriscono dal gestionale. Barbieri, indirizzo, telefono e orario sono quelli
-- veri del salone (T1-21, pubblici sul suo profilo Instagram), così la prova mostra quello che
-- vedrà il cliente. Servizi, durate, prezzi e chi li fa sono INDICATIVI (decisione T3-01): servono
-- a provare la tappa 3 con un listino credibile, finché il salone non dà quello ufficiale. Si
-- cambiano qui (in locale) e dal gestionale (in produzione), mai nel codice.
-- Niente specialità: l'app non le mostra (T1-20).

insert into public.barbieri (nome, ordine) values
  ('Luigi G.', 1),
  ('Vincenzo V.', 2),
  ('Vincenzo I.', 3),
  ('Emanuele I.', 4);

-- Listino indicativo (T3-01): gli stessi servizi delle anteprime approvate, più il taglio bambino.
insert into public.servizi (nome, descrizione, durata_minuti, prezzo_centesimi, ordine) values
  ('Taglio', 'Forbici o macchinetta, con shampoo', 30, 1800, 1),
  ('Sfumatura', 'Bassa, media o alta, rifinita a rasoio', 40, 2200, 2),
  ('Barba', 'Modellatura, panno caldo, olio', 20, 1200, 3),
  ('Sfumatura + barba', 'Il più richiesto', 60, 2800, 4),
  ('Taglio bambino', 'Fino a 10 anni', 20, 1200, 5);

-- Chi fa cosa, indicativo: tutti i barbieri fanno tutti i servizi. Per togliere un servizio a un
-- barbiere basta cancellare la sua riga (dal gestionale, in produzione).
insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, s.id from public.barbieri b cross join public.servizi s;

-- Martedì–sabato, 8:30–20:30, per il salone e per ogni barbiere (la pausa pranzo, se c'è, non è
-- ancora stata indicata).
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, f.inizio, f.fine
from (select id from public.barbieri union all select null) b
cross join generate_series(2, 6) g
cross join (values (time '08:30', time '20:30')) f (inizio, fine);

-- Contatti veri del salone (T1-21). Le coordinate sono approssimate al centro di Mercato San
-- Severino: le precise si mettono dal gestionale.
update public.impostazioni_salone
set indirizzo = 'Via Vanvitelli 2', citta = 'Mercato San Severino',
    telefono = '+393338772310', whatsapp = '+393338772310', instagram = 'galluccioparrucchieri',
    latitudine = 40.785, longitudine = 14.762;

-- Nessuna foto: con i nomi veri, una foto di prova sembrerebbe quella del barbiere. L'app mostra
-- le iniziali finché il salone non carica le foto vere dal gestionale. I file di prova restano in
-- supabase/foto-di-prova/ (li carica la CLI nel bucket salone-pubblico, config.jsonc) per provare
-- le foto a mano: update public.barbieri set foto_percorso = 'barbieri/prova-1.webp' where …
-- Le foto vere si mettono con npm run db:foto (docs/guida/backend.md, "Foto dei barbieri").
