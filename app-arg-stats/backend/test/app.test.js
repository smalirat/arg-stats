// La API de punta a punta en lo que no necesita la base: rutas, validación,
// errores y cabeceras. Supabase no se contacta (la URL es ficticia).
process.env.SUPABASE_URL ??= 'http://127.0.0.1:59999';
process.env.SUPABASE_PUBLISHABLE_KEY ??= 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

const app = require('../server');

let servidor;
let base;

before(async () => {
    servidor = app.listen(0, '127.0.0.1');
    await new Promise((r) => servidor.once('listening', r));
    base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => servidor.close());

test('GET /api/salud responde sin la base', async () => {
    const r = await fetch(`${base}/api/salud`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { status: 'ok' });
});

test('no anuncia el framework ni permite CORS', async () => {
    const r = await fetch(`${base}/api/salud`, { headers: { Origin: 'https://otro-sitio.com' } });
    assert.equal(r.headers.get('x-powered-by'), null);
    assert.equal(r.headers.get('access-control-allow-origin'), null);
});

test('una ruta que no existe da 404 en JSON', async () => {
    const r = await fetch(`${base}/api/no-existe`);
    assert.equal(r.status, 404);
    const json = await r.json();
    assert.equal(json.status, 'fail');
});

test('un ID no numérico da 400 antes de llegar a la base', async () => {
    for (const ruta of ['/api/equipos/abc', '/api/jugadores/1;DROP', '/api/partidos/-1', '/api/ediciones/1.5']) {
        const r = await fetch(`${base}${ruta}`);
        assert.equal(r.status, 400, ruta);
    }
});

test('un error interno no expone detalles', async () => {
    // Con la base inalcanzable, una ruta real falla: la respuesta no lleva stack ni el error original
    const r = await fetch(`${base}/api/equipos/1`);
    assert.ok(r.status >= 500, `status ${r.status}`);
    const json = await r.json();
    assert.equal(json.stack, undefined);
    assert.equal(json.error, undefined);
});
