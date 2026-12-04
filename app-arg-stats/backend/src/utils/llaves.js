// Cuadro de eliminación directa de una edición, armado con sus partidos (y, si el
// torneo tiene formato conocido, con la tabla). Lógica pura: no toca la base.
//
// Cada ronda tiene la mitad de cruces que la anterior: el cruce k de una ronda lo
// juegan los ganadores de los cruces 2k y 2k+1 de la anterior (como en FotMob).
// - Con formato (config/playoffs) y tabla: la primera ronda sale de los cruces del
//   formato. Si el playoff todavía no empezó, es una proyección con la tabla actual.
// - Sin formato (copas, reducidos, torneos viejos): el orden sale de los partidos,
//   de la final hacia atrás (quién vino de qué cruce).
// Las rondas sin jugar quedan "a definir" con el origen de cada lugar.

const RONDAS = ['1/64', '1/32', '1/16', '1/8', '1/4', '1/2', 'final'];
const TERMINADO = ['FT', 'AET', 'Pen'];

const rondaDe = (p) => String(p.ronda ?? '').toLowerCase();
const esEliminatoria = (p) => RONDAS.includes(rondaDe(p));
const zonaLetra = (zona) => String(zona ?? '').trim().match(/([A-Z0-9])$/i)?.[1]?.toUpperCase() ?? null;

// Un cruce: los partidos de dos equipos en una ronda (ida y vuelta, o uno solo)
const armarCruce = (partidos) => {
    const legs = [...partidos].sort((a, b) => String(a.fecha_utc).localeCompare(String(b.fecha_utc)));
    const [a, b] = [legs[0].equipo_local_id, legs[0].equipo_visitante_id];
    const jugados = legs.filter(p => TERMINADO.includes(p.estado));
    const goles = { [a]: 0, [b]: 0 };
    for (const p of jugados) {
        goles[p.equipo_local_id] += p.goles_local;
        goles[p.equipo_visitante_id] += p.goles_visitante;
    }
    const definido = jugados.length > 0 && jugados.length === legs.length;
    let ganador = null, penales = null;
    if (definido) {
        if (goles[a] !== goles[b]) ganador = goles[a] > goles[b] ? a : b;
        else {
            const ult = legs.at(-1);
            if (ult.penales_local != null && ult.penales_visitante != null && ult.penales_local !== ult.penales_visitante) {
                penales = { [ult.equipo_local_id]: ult.penales_local, [ult.equipo_visitante_id]: ult.penales_visitante };
                ganador = ult.penales_local > ult.penales_visitante ? ult.equipo_local_id : ult.equipo_visitante_id;
            }
        }
    }
    return {
        equipos: [a, b],
        partidos: legs,
        goles: jugados.length ? goles : null,
        penales,
        ganador,
        estado: definido ? 'jugado' : jugados.length ? 'en juego' : 'pendiente',
    };
};

const tieneA = (cruce, equipoId) => equipoId != null && cruce.equipos.includes(equipoId);
const porFecha = (a, b) => String(a.partidos[0].fecha_utc).localeCompare(String(b.partidos[0].fecha_utc));

// Cruce jugado sin ganador por goles ni penales (p. ej. gol de visitante, que el
// cuadro no calcula): ganó el que aparece jugando la ronda siguiente
const inferirGanador = (cruce, siguientes) => {
    if (cruce.ganador != null || cruce.estado !== 'jugado') return;
    const real = siguientes.find(c => cruce.equipos.some(id => tieneA(c, id)));
    if (real) cruce.ganador = cruce.equipos.find(id => tieneA(real, id));
};

// Orden de los cruces de cada ronda reconstruido de arriba hacia abajo: los dos
// cruces de los que salió cada equipo de un cruce quedan juntos
const ordenarDesdeArriba = (reales, presentes) => {
    const orden = new Map();
    let ordenados = [...reales.get(presentes.at(-1))].sort(porFecha);
    orden.set(presentes.at(-1), ordenados);
    for (let i = presentes.length - 2; i >= 0; i--) {
        const abajo = reales.get(presentes[i]);
        const usados = new Set();
        const lista = [];
        for (const arriba of ordenados) {
            for (const id of arriba.equipos) {
                const idx = abajo.findIndex((c, j) => !usados.has(j) && tieneA(c, id));
                if (idx >= 0) { usados.add(idx); lista.push(abajo[idx]); }
            }
        }
        ordenados = [...lista, ...abajo.filter((_, j) => !usados.has(j)).sort(porFecha)];
        orden.set(presentes[i], ordenados);
    }
    return orden;
};

// Rondas siguientes a la primera: cruce k = ganadores de 2k y 2k+1. conflicto:
// los partidos reales no siguen ese orden (el cuadro de ese año cruzaba distinto)
const completarRondas = (primera, slots, reales) => {
    const rondas = [{ ronda: primera, cruces: slots }];
    const usados = new Set();
    let conflicto = false;
    let anterior = slots;
    for (let r = RONDAS.indexOf(primera) + 1; r < RONDAS.length && anterior.length > 1 && anterior.length % 2 === 0; r++) {
        const ronda = RONDAS[r];
        const jugados = reales.get(ronda) ?? [];
        const cruces = [];
        for (let k = 0; k < anterior.length / 2; k++) {
            const [x, y] = [anterior[2 * k], anterior[2 * k + 1]];
            inferirGanador(x, jugados);
            inferirGanador(y, jugados);
            const ids = [x.ganador, y.ganador];
            const real = jugados.find(c => ids.some(id => tieneA(c, id)));
            if (real && (usados.has(real) || ids.some(id => id != null && !tieneA(real, id)))) conflicto = true;
            if (real) usados.add(real);
            // De dónde sale cada lugar: el ganador del cruce n de la ronda anterior
            const origen = [{ ronda: RONDAS[r - 1], numero: 2 * k + 1 }, { ronda: RONDAS[r - 1], numero: 2 * k + 2 }];
            cruces.push(real
                ? { ...real, origen }
                : { equipos: ids, origen, partidos: [], goles: null, penales: null, ganador: null, estado: 'pendiente' });
        }
        rondas.push({ ronda, cruces });
        anterior = cruces;
    }
    // Algún cruce real posterior a la primera ronda que no entró en el cuadro
    const desde = RONDAS.indexOf(primera);
    if ([...reales].some(([r, cs]) => RONDAS.indexOf(r) > desde && cs.some(c => !usados.has(c)))) conflicto = true;
    return { rondas, conflicto };
};

/**
 * - partidos: los de la edición (los que no son de eliminación se ignoran)
 * - posiciones: filas { equipo_id, zona, posicion } de la edición
 * - formato: el de config/playoffs, o null
 * Devuelve null si no hay cuadro, o { proyectado, rondas: [{ ronda, cruces }] }.
 * Cada cruce: { equipos: [id|null, id|null], semillas, origen, goles, penales,
 * ganador, estado, partidos }.
 */
const armarLlaves = ({ partidos, posiciones = [], formato = null }) => {
    const ko = partidos.filter(esEliminatoria);

    // Cruces jugados (o programados) por ronda
    const porRonda = new Map();
    for (const p of ko) {
        const clave = [p.equipo_local_id, p.equipo_visitante_id].sort().join('-');
        const ronda = rondaDe(p);
        if (!porRonda.has(ronda)) porRonda.set(ronda, new Map());
        const ronda_ = porRonda.get(ronda);
        if (!ronda_.has(clave)) ronda_.set(clave, []);
        ronda_.get(clave).push(p);
    }
    const reales = new Map([...porRonda].map(([r, m]) => [r, [...m.values()].map(armarCruce)]));

    // Primera ronda: la del formato o la más temprana que tenga partidos
    const conPartidos = RONDAS.filter(r => reales.has(r));
    const sembrar = formato && posiciones.some(f => f.zona) && (!conPartidos.length || RONDAS.indexOf(conPartidos[0]) >= RONDAS.indexOf(formato.primera));
    const primera = sembrar ? formato.primera : conPartidos[0];
    if (!primera) return null;

    let slots = null;
    let proyectado = false;

    if (sembrar) {
        const equipoEn = new Map(posiciones.map(f => [`${zonaLetra(f.zona)}${f.posicion}`, f.equipo_id]));
        const semillas = formato.cruces.map(([za, pa, zb, pb]) => ({ a: `${pa}${za}`, b: `${pb}${zb}`, ids: [equipoEn.get(`${za}${pa}`), equipoEn.get(`${zb}${pb}`)] }));
        const jugadosPrimera = reales.get(primera) ?? [];
        const encajan = semillas.every(s => s.ids.every(id => id != null)) &&
            jugadosPrimera.every(c => semillas.some(s => s.ids.every(id => c.equipos.includes(id))));
        if (encajan) {
            proyectado = !ko.length;
            slots = semillas.map(s => {
                const real = jugadosPrimera.find(c => s.ids.every(id => c.equipos.includes(id)));
                const semillaDe = { [s.ids[0]]: s.a, [s.ids[1]]: s.b };
                return real
                    ? { ...real, semillas: real.equipos.map(id => semillaDe[id]) }
                    : { equipos: s.ids, semillas: [s.a, s.b], partidos: [], goles: null, penales: null, ganador: null, estado: 'pendiente' };
            });
        }
    }

    const presentes = RONDAS.slice(RONDAS.indexOf(primera)).filter(r => reales.has(r));
    let rondas;

    if (slots) {
        let armado = completarRondas(primera, slots, reales);
        if (armado.conflicto && presentes.length > 1) {
            // El cuadro de ese año no cruzaba como el formato: se ordena por los
            // partidos jugados y se conservan las semillas
            const orden = ordenarDesdeArriba(reales, presentes).get(primera);
            const pos = (s) => { const i = orden.findIndex(c => c.partidos === s.partidos); return i < 0 ? Infinity : i; };
            armado = completarRondas(primera, [...slots].sort((a, b) => pos(a) - pos(b)), reales);
        }
        rondas = armado.rondas;
    } else {
        // Sin formato: el orden se reconstruye desde la última ronda jugada hacia atrás
        const orden = ordenarDesdeArriba(reales, presentes);
        const armado = completarRondas(primera, orden.get(primera), reales);
        // Rondas que no encajan de a pares (cruces sin cargar, rondas salteadas):
        // se muestran tal como se jugaron, sin unir
        rondas = armado.conflicto
            ? presentes.map(r => ({ ronda: r, cruces: orden.get(r) }))
            : armado.rondas;
    }

    // Cruces empatados sin penales (gol de visitante, ventaja deportiva del
    // reducido): ganó el que aparece en alguna ronda posterior
    rondas.forEach((r, i) => {
        const despues = rondas.slice(i + 1).flatMap(x => x.cruces);
        r.cruces.forEach(c => inferirGanador(c, despues));
    });

    // Número de cada cruce dentro de su ronda (para "Ganador octavos 3")
    for (const r of rondas) r.cruces = r.cruces.map((c, i) => ({ ...c, numero: i + 1 }));
    return { proyectado, rondas };
};

module.exports = { RONDAS, esEliminatoria, armarLlaves, armarCruce };
