// Configurazione di Babel. Metro accende da solo il React Compiler (app.config.ts,
// experiments.reactCompiler); Jest no, quindi nei test lo si aggiunge qui: così i test provano
// lo stesso codice che gira nell'app, comprese le memorizzazioni del compilatore.
module.exports = function (api) {
  const jest = api.caller((caller) => caller?.bundler === 'jest');
  return {
    presets: ['babel-preset-expo'],
    overrides: jest
      ? [{ exclude: /node_modules/, plugins: [['babel-plugin-react-compiler', { target: '19' }]] }]
      : [],
  };
};
