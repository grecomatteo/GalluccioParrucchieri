// L'impronta della parte nativa decide a quali build arriva un aggiornamento rapido
// (docs/guida/rilascio.md). Di partenza ci entrano anche i comandi di package.json e .gitignore, che
// nell'app non finiscono: qui contano come vuoti, o il primo comando nuovo fermerebbe le correzioni
// per tutti. Mai `sourceSkips` qui: sostituisce l'elenco di partenza, che esclude già versione e
// eas.json, invece di aggiungersi.
const fuori = new Set(['packageJson:scripts', '.gitignore']);

/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  fileHookTransform: (fonte, pezzo) =>
    fuori.has(fonte.type === 'file' ? fonte.filePath : fonte.id) ? null : pezzo,
};
