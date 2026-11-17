import http from '../../../shared/api/http-common';

// Contract owned by BD PROFESIONALES (backend professional-registry routes):
//   GET /professional-registry/postgraduates/eligibility?fun52Ids=1,2,3
//   -> { data: { "<fun52Id>": { applies, roleCode, degrees: [{ type, typeLabel, area, areaLabel, name, foreign,
//        validated, qualifies }] } | null } }
// `degrees` lists every degree in an area that qualifies the row's role; a foreign one that is not validated comes with
// qualifies: false. The legal module depends only on this contract, never on the professional-registry feature.

const ROUTE = '/professional-registry/postgraduates/eligibility';
const MAX_IDS = 100;

const toIds = fun52Ids => Array.from(new Set((Array.isArray(fun52Ids) ? fun52Ids : [])
  .map(Number)
  .filter(id => Number.isInteger(id) && id > 0)));

const text = value => (typeof value === 'string' ? value.trim() : '');

const toDegree = degree => {
  if (!degree || typeof degree !== 'object' || !text(degree.name)) return null;
  const foreign = degree.foreign === true;
  return {
    type: text(degree.type),
    typeLabel: text(degree.typeLabel) || text(degree.type),
    area: text(degree.area),
    areaLabel: text(degree.areaLabel) || text(degree.area),
    name: text(degree.name),
    foreign,
    validated: foreign ? degree.validated === true : null,
    // A server that does not say it is judged by the rule itself: a foreign degree counts only when validated.
    qualifies: typeof degree.qualifies === 'boolean' ? degree.qualifies : !foreign || degree.validated === true,
  };
};

const toEntry = entry => {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry) || typeof entry.applies !== 'boolean') return null;
  const degrees = (Array.isArray(entry.degrees) ? entry.degrees : []).map(toDegree).filter(Boolean);
  const qualifying = degrees.filter(degree => degree.qualifies);
  // "applies" is only believed with a degree to show for it.
  return {
    applies: entry.applies && qualifying.length > 0,
    roleCode: text(entry.roleCode) || null,
    degrees: qualifying,
    unvalidated: degrees.filter(degree => !degree.qualifies),
    // Degrees of the person in an area that does not enable the role (0 from a server that does not say).
    otherAreas: Number.isInteger(entry.otherAreas) && entry.otherAreas > 0 ? entry.otherAreas : 0,
  };
};

export const ELIGIBILITY_MODE = {
  AUTOMATIC: 'automatic', // the server judges POSTGRADO: the legal grid shows it read only
  LEGACY: 'legacy', // the server predates the feature (404): the legal grid keeps the old editable POSTGRADO
  UNAVAILABLE: 'unavailable', // a transient failure: read only, stored value, "Sin validación"
};

const isNotFound = error => error?.response?.status === 404;

async function fetchChunk(ids, signal) {
  const response = await http.get(`${ROUTE}?fun52Ids=${ids.join(',')}`, {
    signal,
    skipErrorLog: true,
    skipDovelaErrorCapture: true,
  });
  const data = response?.data?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Unexpected eligibility body');
  return data;
}

/**
 * Whether a BD PROFESIONALES postgraduate qualifies the role of each FUN 5.2 row, by fun_52s id, and which mode the
 * server supports. Ids above MAX_IDS go in several requests. Never throws.
 *   { mode: 'automatic', entries }  every requested id has a key: its judgment, or null when the registry does not judge
 *                                   the row (no confident link, a role that does not admit postgraduates)
 *   { mode: 'legacy', entries: {} }       the server answers 404: it has no automatic POSTGRADO
 *   { mode: 'unavailable', entries: {} }  any other failure (5xx, network, an unexpected body): never "it does not apply"
 * @param {Array<number|string>} fun52Ids
 */
export async function fetchPostgraduateEligibility(fun52Ids, { signal } = {}) {
  const ids = toIds(fun52Ids);
  if (!ids.length) return { mode: ELIGIBILITY_MODE.AUTOMATIC, entries: {} };
  try {
    const entries = {};
    for (let start = 0; start < ids.length; start += MAX_IDS) {
      const chunk = ids.slice(start, start + MAX_IDS);
      const data = await fetchChunk(chunk, signal);
      chunk.forEach(id => { entries[String(id)] = toEntry(data[String(id)]); });
    }
    return { mode: ELIGIBILITY_MODE.AUTOMATIC, entries };
  } catch (error) {
    return { mode: isNotFound(error) ? ELIGIBILITY_MODE.LEGACY : ELIGIBILITY_MODE.UNAVAILABLE, entries: {} };
  }
}
