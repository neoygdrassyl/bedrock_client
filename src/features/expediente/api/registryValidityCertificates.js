import http from '../../../shared/api/http-common';

// Contract owned by BD PROFESIONALES (backend professional-registry routes):
//   GET /professional-registry/validity-certificates/latest?fun52Ids=1,2,3
//   -> { data: { "<fun52Id>": { code, issueDate, registryId, certificateId, hasFile } | null } }
// The legal module depends only on this contract, never on the professional-registry feature.

const ROUTE = '/professional-registry/validity-certificates/latest';
const MAX_IDS = 100;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const toIds = fun52Ids => Array.from(new Set((Array.isArray(fun52Ids) ? fun52Ids : [])
  .map(Number)
  .filter(id => Number.isInteger(id) && id > 0)))
  .slice(0, MAX_IDS);

const toCertificate = entry => (entry && typeof entry === 'object' && !Array.isArray(entry)
  && typeof entry.code === 'string' && entry.code.trim() && DATE_ONLY.test(String(entry.issueDate || ''))
  ? { code: entry.code.trim(), issueDate: entry.issueDate }
  : null);

/**
 * The most recent BD PROFESIONALES validity certificate of the professional behind each FUN 5.2 row, by fun_52s id.
 * Rows without one are left out. Never throws: any failure (an older backend answering 404, a 5xx, the network)
 * resolves to an empty map, so the caller behaves as if the registry had nothing.
 * @param {Array<number|string>} fun52Ids
 * @returns {Promise<Record<string, { code: string, issueDate: string }>>}
 */
export async function fetchLatestValidityCertificates(fun52Ids, { signal } = {}) {
  const ids = toIds(fun52Ids);
  if (!ids.length) return {};
  try {
    const response = await http.get(`${ROUTE}?fun52Ids=${ids.join(',')}`, {
      signal,
      skipErrorLog: true,
      skipDovelaErrorCapture: true,
    });
    const data = response?.data?.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return ids.reduce((certificates, id) => {
      const certificate = toCertificate(data[String(id)]);
      if (certificate) certificates[String(id)] = certificate;
      return certificates;
    }, {});
  } catch {
    return {};
  }
}
