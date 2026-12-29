// Le email dell'accesso le spedisce Supabase, non il postino: qui si controlla che i modelli
// abbiano l'aspetto delle altre, un codice solo e niente da scaricare (T5-16).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const cartella = join(__dirname, '../../../supabase/templates');
const leggi = (nome: string) => readFileSync(join(cartella, nome), 'utf8');
const conCodice = [
  'cambio-email.html',
  'conferma.html',
  'recupero-password.html',
  'riautenticazione.html',
];
const avvisi = [
  'avviso-email-cambiata.html',
  'avviso-fattore-attivato.html',
  'avviso-fattore-tolto.html',
  'avviso-password-cambiata.html',
];

it('i modelli sono questi otto', () => {
  expect(readdirSync(cartella).sort()).toEqual([...avvisi, ...conCodice].sort());
});

it.each([...conCodice, ...avvisi])('%s: nome del salone, italiano, niente da scaricare', (nome) => {
  const html = leggi(nome);
  expect(html).toMatch(/^<!doctype html>\n<html lang="it">/);
  expect(html.match(/Galluccio Parrucchieri/g)).toHaveLength(1);
  expect(html).not.toMatch(/<img|href=|src=|url\(|<script|<link/);
});

it.each(conCodice)('%s: un codice solo, con quanto dura', (nome) => {
  const html = leggi(nome);
  expect(html.match(/\{\{ \.Token \}\}/g)).toHaveLength(1);
  expect(html).toContain('entro 10 minuti');
});

it.each(avvisi)('%s: dice quale account, senza codici', (nome) => {
  const html = leggi(nome);
  expect(html).toContain('{{ .Email }}');
  expect(html).not.toContain('.Token');
});
