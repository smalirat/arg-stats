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

// Nombre del tipo de playoff para el selector de la pestaña Llaves, según cómo
// FotMob nombra las ediciones de eliminación directa de cada temporada
const ETAPA = { 1: 'Primera', 2: 'Segunda', 3: 'Tercera', 4: 'Cuarta', 5: 'Quinta' };
const TIPOS = [
    [/Championship Playoff$/i, 'Final por el campeonato'],
    [/Promotion Playoff$/i, 'Reducido por el ascenso'],
    [/Relegation Playoff$/i, 'Descenso'],
    [/Relegation 2nd Stage$/i, 'Descenso, segunda etapa'],
    [/Desempate Descenso$/i, 'Desempate por el descenso'],
    [/Additional match$/i, 'Partido adicional'],
    [/Promoci[oó]n$/i, 'Promoción'],
    [/Fase Tercer Ascenso$/i, 'Tercer ascenso'],
    [/Complemento Final Stage$/i, 'Complemento, etapa final'],
    [/Final Stage$/i, 'Etapa final'],
    [/(\d)(st|nd|rd|th) stage$/i, (m) => `${ETAPA[m[1]] ?? m[1]} etapa`],
    [/Superfinal$/i, 'Superfinal'],
    [/Liguilla (\w+)$/i, (m) => `Liguilla ${m[1]}`],
    [/Playoff$/i, 'Reducido'],
];

/** tieneFechas: la edición también tiene fase regular (Apertura, Clausura, Copa de la Liga) */
const tipoDePlayoff = (edicion, tieneFechas = false) => {
    for (const [re, nombre] of TIPOS) {
        const m = edicion.nombre_torneo.match(re);
        if (m) return typeof nombre === 'function' ? nombre(m) : nombre;
    }
    return tieneFechas ? 'Playoff' : 'Cuadro';
};

module.exports = { FORMATOS, formatoDe, tipoDePlayoff };
