// Lógica pura del backend: no toca la base
const { test } = require('node:test');
const assert = require('node:assert/strict');

const { esTerminado, esPendiente, resultadoPara, tieneTabla, lineaDe, masComun, promedio } = require('../src/utils/futbol');
const { percentil, redondear } = require('../src/utils/metricas');
const { conCache } = require('../src/utils/cache');
const { traerTodo, fechaIso } = require('../src/utils/traerTodo');

test('esTerminado y esPendiente según el estado y la fecha', () => {
    assert.equal(esTerminado({ estado: 'FT' }), true);
    assert.equal(esTerminado({ estado: 'Pen' }), true);
    assert.equal(esTerminado({ estado: 'NS' }), false);
    const ahora = '2026-06-01T00:00:00Z';
    assert.equal(esPendiente({ estado: 'NS', fecha_utc: '2026-06-02T20:00:00Z' }, ahora), true);
    // Programado pero con la fecha ya pasada: no cuenta como próximo
    assert.equal(esPendiente({ estado: 'NS', fecha_utc: '2026-05-30T20:00:00Z' }, ahora), false);
    assert.equal(esPendiente({ estado: 'NS', fecha_utc: null }, ahora), false);
});

test('resultadoPara: los penales desempatan', () => {
    const partido = { equipo_local_id: 1, equipo_visitante_id: 2, goles_local: 2, goles_visitante: 1 };
    assert.equal(resultadoPara(partido, 1), 'G');
    assert.equal(resultadoPara(partido, 2), 'P');
    const empate = { ...partido, goles_visitante: 2 };
    assert.equal(resultadoPara(empate, 1), 'E');
    const definidoPorPenales = { ...empate, penales_local: 3, penales_visitante: 4 };
    assert.equal(resultadoPara(definidoPorPenales, 1), 'P');
    assert.equal(resultadoPara(definidoPorPenales, 2), 'G');
});

test('tieneTabla: las copas y los playoffs no tienen tabla', () => {
    assert.equal(tieneTabla({ nombre_torneo: 'Liga Profesional Clausura' }), true);
    assert.equal(tieneTabla({ nombre_torneo: 'Liga Profesional Clausura Playoff' }), false);
    assert.equal(tieneTabla({ nombre_torneo: 'Copa Argentina' }), false);
});

test('lineaDe traduce el código de posición de FotMob', () => {
    assert.equal(lineaDe(11), 'Arqueros');
    assert.equal(lineaDe('34'), 'Defensores');
    assert.equal(lineaDe(76), 'Mediocampistas');
    assert.equal(lineaDe(115), 'Delanteros');
    assert.equal(lineaDe(null), null);
});

test('masComun, promedio, percentil y redondear', () => {
    assert.equal(masComun(['a', 'b', 'a', null]), 'a');
    assert.equal(masComun([]), null);
    assert.equal(promedio([7, 8]), 7.5);
    assert.equal(promedio([]), null);
    assert.equal(percentil(5, [1, 5, 10, null]), 67);
    assert.equal(percentil(null, [1, 2]), null);
    assert.equal(redondear(1.23456), 1.23);
    assert.equal(redondear(NaN), null);
});

test('fechaIso deja todas las fechas en ISO con zona', () => {
    assert.equal(fechaIso('2024-01-25 22:00:00'), '2024-01-25T22:00:00Z');
    assert.equal(fechaIso('2026-07-23T22:30:00.000Z'), '2026-07-23T22:30:00.000Z');
    assert.equal(fechaIso('2026-07-23T22:30:00+00:00'), '2026-07-23T22:30:00+00:00');
    assert.equal(fechaIso(null), null);
});

test('traerTodo pide páginas de 1000 hasta que una viene incompleta', async () => {
    const filas = Array.from({ length: 2500 }, (_, i) => i);
    const pedidos = [];
    const consulta = () => ({
        range: async (desde, hasta) => {
            pedidos.push([desde, hasta]);
            return { data: filas.slice(desde, hasta + 1), error: null };
        },
    });
    const resultado = await traerTodo(consulta);
    assert.equal(resultado.length, 2500);
    assert.deepEqual(pedidos, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('traerTodo propaga el error de Supabase', async () => {
    const consulta = () => ({ range: async () => ({ data: null, error: new Error('caída') }) });
    await assert.rejects(traerTodo(consulta), /caída/);
});

test('conCache calcula una sola vez y comparte el cálculo en curso', async () => {
    let llamadas = 0;
    const lento = conCache(async () => {
        llamadas += 1;
        await new Promise((r) => setTimeout(r, 10));
        return { valor: llamadas };
    }, 5);
    const [a, b] = await Promise.all([lento(), lento()]);
    const c = await lento();
    assert.equal(llamadas, 1);
    assert.equal(a, b);
    assert.equal(c, a);
});
