// Formato del playoff de los torneos de Primera que lo tienen. Sirve para ordenar
// el cuadro y para proyectarlo con la tabla actual antes de que empiece.
//
// cruces: los partidos de la primera ronda en el orden del cuadro, como
// [zona, posición, zona, posición] (el primero, mejor ubicado, es local). En la
// ronda siguiente se cruzan los ganadores del 1 y el 2, del 3 y el 4, etc.
// Sacado de las llaves de FotMob (drawOrder) y de las tablas finales: igual en
// Apertura y Clausura 2025, Apertura y Clausura 2026.
const FORMATOS = [
    {
        torneo: /^Liga Profesional (Apertura|Clausura)$/,
        desde: 2025,
        primera: '1/8',
        cruces: [
            ['A', 1, 'B', 8], ['B', 4, 'A', 5], ['A', 3, 'B', 6], ['B', 2, 'A', 7],
            ['B', 1, 'A', 8], ['A', 4, 'B', 5], ['A', 2, 'B', 7], ['B', 3, 'A', 6],
        ],
    },
    {
        // Copa de la Liga 2021 a 2024: dos zonas, pasan cuatro de cada una
        torneo: /^Copa de la Liga Profesional$/,
        desde: 2021,
        primera: '1/4',
        cruces: [['A', 1, 'B', 4], ['B', 2, 'A', 3], ['B', 1, 'A', 4], ['A', 2, 'B', 3]],
    },
];

const formatoDe = (edicion) => FORMATOS.find(f =>
    f.torneo.test(edicion.nombre_torneo) && Number(String(edicion.temporada).slice(0, 4)) >= f.desde) ?? null;

module.exports = { FORMATOS, formatoDe };
