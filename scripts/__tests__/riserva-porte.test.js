const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { occupate } = require('../riserva-porte');

describe('porte del Supabase locale in CI', () => {
  it('riconosce una porta occupata e una libera', async () => {
    const server = net.createServer();
    await new Promise((pronto) => server.listen(0, '0.0.0.0', pronto));
    const { port } = server.address();
    expect(await occupate(port, port)).toEqual([port]);
    await new Promise((chiuso) => server.close(chiuso));
    expect(await occupate(port, port)).toEqual([]);
  });

  it('fuori dalla CI non tocca niente: chiuderebbe le connessioni di un Supabase acceso', () => {
    const env = { ...process.env, GITHUB_ACTIONS: '' };
    const script = path.join(__dirname, '../riserva-porte.js');
    const { status, stderr } = spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
    expect(status).toBe(2);
    expect(stderr).toContain('solo alle macchine della CI');
  });
});
