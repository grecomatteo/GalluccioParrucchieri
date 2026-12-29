// L'impronta della parte nativa decide a quali build arriva un aggiornamento rapido
// (docs/guida/rilascio.md). Il numero di versione non ne fa parte: cresce anche con un aggiornamento
// rapido, che altrimenti non raggiungerebbe nessuna build già installata.
/** @type {import('@expo/fingerprint').Config} */
module.exports = { sourceSkips: ['ExpoConfigVersions'] };
