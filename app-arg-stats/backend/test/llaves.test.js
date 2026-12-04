const { test } = require('node:test');
const assert = require('node:assert/strict');

const { armarLlaves, armarCruce, esEliminatoria } = require('../src/utils/llaves');
const { formatoDe } = require('../src/config/playoffs');

// Equipos: zona A = 101..108, zona B = 201..208 (posición = último dígito)
const posiciones = [
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ equipo_id: 100 + n, zona: 'Group A', posicion: n })),
    ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ equipo_id: 200 + n, zona: 'Group B', posicion: n })),
];
const formato = formatoDe({ nombre_torneo: 'Liga Profesional Clausura', temporada: '2026' });

let id = 1;
const partido = (ronda, local, visitante, gl, gv, extra = {}) => ({
    partido_id: id++, ronda, equipo_local_id: local, equipo_visitante_id: visitante,
    goles_local: gl, goles_visitante: gv, estado: gl == null ? 'N/A' : 'FT',
    fecha_utc: `2026-11-${String(10 + id).padStart(2, '0')}T20:00:00.000Z`, ...extra,
});

test('esEliminatoria: solo las rondas de eliminación', () => {
    assert.equal(esEliminatoria({ ronda: '1/8' }), true);
    assert.equal(esEliminatoria({ ronda: 'Final' }), true);
    assert.equal(esEliminatoria({ ronda: '12' }), false);
    assert.equal(esEliminatoria({ ronda: null }), false);
});

test('formatoDe: Apertura/Clausura desde 2025 y Copa de la Liga desde 2021', () => {
    assert.equal(formatoDe({ nombre_torneo: 'Liga Profesional Apertura', temporada: '2025' })?.primera, '1/8');
    assert.equal(formatoDe({ nombre_torneo: 'Liga Profesional Apertura', temporada: '2024' }), null);
    assert.equal(formatoDe({ nombre_torneo: 'Copa de la Liga Profesional', temporada: '2021/2022' })?.primera, '1/4');
    assert.equal(formatoDe({ nombre_torneo: 'Primera Nacional', temporada: '2026' }), null);
});

test('sin playoff empezado: cuadro proyectado con la tabla', () => {
    const cuadro = armarLlaves({ partidos: [partido('15', 101, 102, 1, 0)], posiciones, formato });
    assert.equal(cuadro.proyectado, true);
    assert.deepEqual(cuadro.rondas.map(r => r.ronda), ['1/8', '1/4', '1/2', 'final']);
    assert.deepEqual(cuadro.rondas[0].cruces.map(c => c.equipos), [
        [101, 208], [204, 105], [103, 206], [202, 107], [201, 108], [104, 205], [102, 207], [203, 106],
    ]);
    assert.deepEqual(cuadro.rondas[0].cruces[1].semillas, ['4B', '5A']);
    // Las rondas siguientes, a definir, dicen de dónde sale cada lugar
    assert.deepEqual(cuadro.rondas[1].cruces[0].equipos, [null, null]);
    assert.deepEqual(cuadro.rondas[1].cruces[0].origen, [{ ronda: '1/8', numero: 1 }, { ronda: '1/8', numero: 2 }]);
});

test('playoff en juego: los ganadores avanzan al cruce que les toca', () => {
    const partidos = [
        partido('1/8', 101, 208, 2, 0),
        partido('1/8', 204, 105, 0, 1),
        partido('1/8', 103, 206, 1, 1, { estado: 'Pen', penales_local: 4, penales_visitante: 5 }),
        partido('1/4', 101, 105, null, null),
    ];
    const cuadro = armarLlaves({ partidos, posiciones, formato });
    assert.equal(cuadro.proyectado, false);
    const [octavos, cuartos] = cuadro.rondas;
    assert.equal(octavos.cruces[0].ganador, 101);
    assert.equal(octavos.cruces[2].ganador, 206);            // por penales
    assert.deepEqual(octavos.cruces[2].penales, { 103: 4, 206: 5 });
    assert.equal(octavos.cruces[3].estado, 'pendiente');      // sin partido cargado
    assert.deepEqual(cuartos.cruces[0].equipos, [101, 105]);  // programado
    assert.equal(cuartos.cruces[0].estado, 'pendiente');
    assert.deepEqual(cuartos.cruces[1].equipos, [206, null]); // un lugar todavía a definir
});

test('sin formato: el orden sale de la final hacia atrás', () => {
    const partidos = [
        partido('1/2', 1, 2, 1, 0), partido('1/2', 3, 4, 0, 2),
        partido('final', 4, 1, 1, 0),
    ];
    const cuadro = armarLlaves({ partidos });
    assert.deepEqual(cuadro.rondas.map(r => r.ronda), ['1/2', 'final']);
    // La semi del local de la final (4) va primero
    assert.deepEqual(cuadro.rondas[0].cruces.map(c => c.equipos), [[3, 4], [1, 2]]);
    assert.equal(cuadro.rondas[1].cruces[0].ganador, 4);
});

test('ida y vuelta: gana el global; con global empatado, los penales de la vuelta', () => {
    const ida = partido('1/4', 1, 2, 2, 1);
    const vuelta = partido('1/4', 2, 1, 1, 0, { estado: 'Pen', penales_local: 3, penales_visitante: 2 });
    const cruce = armarCruce([vuelta, ida]);
    assert.deepEqual(cruce.equipos, [1, 2]);
    assert.deepEqual(cruce.goles, { 1: 2, 2: 2 });
    assert.equal(cruce.ganador, 2);
    assert.equal(cruce.estado, 'jugado');
    // Con solo la ida jugada, el cruce está en juego y sin ganador
    const enJuego = armarCruce([ida, { ...vuelta, estado: 'N/A', goles_local: null, goles_visitante: null }]);
    assert.equal(enJuego.estado, 'en juego');
    assert.equal(enJuego.ganador, null);
});

test('el cuadro de ese año cruzaba distinto que el formato: se ordena por los partidos', () => {
    // Copa de la Liga: el formato cruza cuartos 1 con 2, pero acá se cruzaron 1 con 4
    const copa = formatoDe({ nombre_torneo: 'Copa de la Liga Profesional', temporada: '2021' });
    const partidos = [
        partido('1/4', 101, 204, 1, 0), partido('1/4', 202, 103, 1, 0),
        partido('1/4', 201, 104, 1, 0), partido('1/4', 102, 203, 1, 0),
        partido('1/2', 101, 102, 1, 0), partido('1/2', 202, 201, 1, 0),
        partido('final', 101, 202, 1, 0),
    ];
    const cuadro = armarLlaves({ partidos, posiciones, formato: copa });
    const [cuartos, semis, final] = cuadro.rondas;
    assert.deepEqual(semis.cruces.map(c => c.equipos.slice().sort()), [[101, 102], [201, 202]]);
    // Cada semi sale de dos cuartos vecinos y nadie aparece dos veces
    assert.deepEqual(cuartos.cruces.map(c => c.ganador), [101, 102, 202, 201]);
    assert.deepEqual(cuartos.cruces[0].semillas, ['1A', '4B']);
    assert.equal(final.cruces[0].ganador, 101);
});

test('cruce empatado sin penales (gol de visitante): ganó el que jugó la ronda siguiente', () => {
    const partidos = [
        partido('1/2', 1, 2, 1, 1), partido('1/2', 2, 1, 0, 0),
        partido('1/2', 3, 4, 2, 0),
        partido('final', 2, 3, 1, 0),
    ];
    const cuadro = armarLlaves({ partidos });
    assert.equal(cuadro.rondas[0].cruces.find(c => c.equipos.includes(1)).ganador, 2);
});

test('rondas que no encajan de a pares: se muestran como se jugaron', () => {
    // Una sola semi cargada y la final con un equipo que no viene de ella
    const partidos = [partido('1/2', 1, 2, 3, 1), partido('final', 1, 9, 2, 3)];
    const cuadro = armarLlaves({ partidos });
    assert.deepEqual(cuadro.rondas.map(r => [r.ronda, r.cruces.length]), [['1/2', 1], ['final', 1]]);
    assert.equal(cuadro.rondas[1].cruces[0].ganador, 9);
});

test('tipoDePlayoff: nombre del selector de la pestaña Llaves', () => {
    const { tipoDePlayoff } = require('../src/config/playoffs');
    const t = (nombre_torneo, fechas) => tipoDePlayoff({ nombre_torneo }, fechas);
    assert.equal(t('Primera Nacional Promotion Playoff'), 'Reducido por el ascenso');
    assert.equal(t('Federal A Championship Playoff'), 'Final por el campeonato');
    assert.equal(t('Primera Nacional Relegation Playoff'), 'Descenso');
    assert.equal(t('Federal A 3rd stage'), 'Tercera etapa');
    assert.equal(t('Liga Profesional Apertura', true), 'Playoff');
    assert.equal(t('Copa Argentina'), 'Cuadro');
});
