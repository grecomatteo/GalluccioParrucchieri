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

-- Contatti di prova del salone (numeri e nomi finti, solo per lo sviluppo locale).
update public.impostazioni_salone
set indirizzo = 'Via di Prova 1', citta = '00000 Città di Prova',
    telefono = '+390000000000', whatsapp = '+390000000000', instagram = 'salone.di.prova',
    latitudine = 41.9, longitudine = 12.5;

-- Foto di prova: i file stanno in supabase/foto-di-prova/barbieri/ e li carica la CLI nel bucket
-- salone-pubblico (config.jsonc). Due barbieri con la foto, due senza (l'app mostra le iniziali).
update public.barbieri set foto_percorso = 'barbieri/prova-1.webp' where nome = 'Barbiere Uno';
update public.barbieri set foto_percorso = 'barbieri/prova-2.webp' where nome = 'Barbiere Due';
