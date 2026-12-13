-- PROVVISORIA, NON VA SU MAIN: sostituisce la colonna della 0040 (thread del database) finché la
-- 0040 vera non è su main. Si toglie prima del merge della 0041.
alter table public.barbieri_servizi
  add column if not exists durata_minuti integer check (durata_minuti between 5 and 480);
