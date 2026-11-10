// FUN 5.2 "Cert. Vigencia" prefill (no React): the most recent registration validity certificate of the BD
// PROFESIONALES person picked in the search box. Only its code and issue date are taken; the status (ESTADO) is left
// for the lawyer in the legal module.
import { professionalRegistryService } from '@/features/professional-registry';

export const VALIDITY_CERTIFICATE_HINT = 'Tomado de BD PROFESIONALES (certificado más reciente).';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// The YYYY-MM-DD day of a date or a datetime ('YYYY-MM-DDT...'), or null when it is anything else.
const dayOf = (value) => {
  if (typeof value !== 'string') return null;
  const day = value.slice(0, 10);
  return ISO_DATE.test(day) && (value.length === 10 || value[10] === 'T') ? day : null;
};
const usable = (item) => Boolean(item) && typeof item.code === 'string' && item.code.trim() !== ''
  && dayOf(item.issueDate) !== null;

/**
 * The most recent certificate as the BD "Cert. Vigencia" tab marks it: the latest issue date, the same day the highest
 * id. Entries without a code or a YYYY-MM-DD issue date are skipped.
 * @param {Array<{ id: number, code: string, issueDate: string }>} certificates
 * @returns {{ code: string, issueDate: string }|null}
 */
export function latestValidityCertificate(certificates) {
  if (!Array.isArray(certificates)) return null;
  const latest = certificates.filter(usable).reduce((best, item) => {
    if (!best) return item;
    const date = dayOf(item.issueDate);
    const bestDate = dayOf(best.issueDate);
    if (date !== bestDate) return date > bestDate ? item : best;
    return Number(item.id) > Number(best.id) ? item : best;
  }, null);
  return latest ? { code: latest.code.trim(), issueDate: dayOf(latest.issueDate) } : null;
}

/**
 * The most recent validity certificate of a BD PROFESIONALES person, or null when there is none or the request fails
 * for any reason (an older backend, a role without registry read, the network, a cancel). Never rejects.
 */
export async function fetchLatestValidityCertificate(registryId, { signal } = {}) {
  if (!registryId) return null;
  try {
    const response = await professionalRegistryService.validityCertificatesForPick(registryId, { signal });
    return latestValidityCertificate(response?.data?.data);
  } catch {
    return null;
  }
}

/**
 * Whether a BD certificate is more recent than the one a form shows: its issue date is strictly after `currentDate`,
 * or the form has no date (a code without a date counts as no date). Equal or older keeps the form's certificate, and
 * so does a malformed date on either side (a BD date that is not YYYY-MM-DD never replaces anything).
 * @param {{ issueDate: string }|null} certificate
 * @param {string} currentDate YYYY-MM-DD (a datetime is cut to its date) or empty
 */
export function isNewerCertificate(certificate, currentDate) {
  const issued = dayOf(certificate?.issueDate);
  if (!issued) return false;
  if (currentDate === null || currentDate === undefined || currentDate === '') return true;
  const current = dayOf(String(currentDate));
  return current !== null && issued > current;
}
