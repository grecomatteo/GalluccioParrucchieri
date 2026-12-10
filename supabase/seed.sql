-- Dati di prova SOLO per lo sviluppo locale (npm run db:reset li ricarica).
-- Non sono i dati veri del salone e non vanno mai in produzione: quelli si inseriscono dal gestionale.

insert into public.barbieri (nome, specialita, ordine) values
  ('Barbiere Uno', 'Sfumature', 1),
  ('Barbiere Due', 'Barba', 2),
  ('Barbiere Tre', 'Tagli classici', 3),
  ('Barbiere Quattro', 'Colore', 4);

insert into public.servizi (nome, durata_minuti, prezzo_centesimi, ordine) values
  ('Taglio (prova)', 30, 1800, 1),
  ('Barba (prova)', 15, 1000, 2),
  ('Taglio e barba (prova)', 45, 2500, 3);

insert into public.barbieri_servizi (barbiere_id, servizio_id)
select b.id, s.id from public.barbieri b cross join public.servizi s;

-- Martedì–sabato, 9–13 e 15–19, per il salone e per ogni barbiere.
insert into public.orari_settimanali (barbiere_id, giorno_settimana, inizio, fine)
select b.id, g, f.inizio, f.fine
from (select id from public.barbieri union all select null) b
cross join generate_series(2, 6) g
cross join (values (time '09:00', time '13:00'), (time '15:00', time '19:00')) f (inizio, fine);
