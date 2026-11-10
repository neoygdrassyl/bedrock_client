// Autofill of the "Certificado vigencia" ID and FECHA columns from BD PROFESIONALES.
//
// Policy: only expedientes radicated on or after this date (fun_0.date, the radication date the clocks also start
// from) take the most recent registry certificate. Historic expedientes keep exactly what their FUN 5.2 rows say and
// the registry is not even queried for them; so do expedientes without a usable radication date. The legal filing
// date is deliberately not used here: old, desisted or incomplete expedientes may never have that clock. CUMPLE keeps
// checking the shown certificate against the legal filing date as always.
export const REGISTRY_VALIDITY_AUTOFILL_SINCE = '2026-11-10';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const filled = value => value !== undefined && value !== null && String(value).trim() !== '';

/** Whether an expediente with this radication date (fun_0.date) takes the registry autofill. */
export function registryAutofillApplies(radicationDate) {
  if (!filled(radicationDate)) return false;
  const day = String(radicationDate).slice(0, 10);
  return DATE_ONLY.test(day) && day >= REGISTRY_VALIDITY_AUTOFILL_SINCE;
}

/** Whether the FUN 5.2 row already has its own certificate ID or date (those always win). */
export const hasOwnValidityCertificate = professional => filled(professional?.registration_certificate_id)
  || filled(professional?.registration_certificate_date);

/** The registry certificate the row shows instead of its own empty values, or null. */
export function registryCertificateFor(professional, registryCertificates) {
  if (!professional?.id || hasOwnValidityCertificate(professional)) return null;
  return registryCertificates?.[String(professional.id)] || null;
}
