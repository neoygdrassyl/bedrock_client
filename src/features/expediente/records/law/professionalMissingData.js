// Which data of a FUN 5.2 row the legal module's "Profesionales responsables" table is missing (no React). The legal
// module does not edit them: they are entered in BD PROFESIONALES and the row is then updated in Actualizar (5.2).
//   matrícula (5.2.6) and its issue date (5.2.7)
//   the validity certificate ID or date, as SHOWN (a value autofilled from BD PROFESIONALES is not missing)
//   the specific experience (ACREDITADA, 5.2.9), only for a role that requires experience and without POSTGRADO
import { getRequiredExperienceYears } from './professionalResponsibility.constants';

export const MISSING = {
  REGISTRATION: 'matrícula',
  REGISTRATION_DATE: 'fecha de matrícula',
  CERTIFICATE: 'certificado de vigencia',
  EXPERIENCE: 'experiencia específica',
};

export const MISSING_DATA_NOTE = 'Hay información faltante de algunos profesionales. Ingrésela en el módulo BD PROFESIONALES '
  + 'y luego actualice el profesional en el módulo Actualizar (5.2).';
export const MISSING_CELL_HINT = 'Falta: ingréselo en BD PROFESIONALES y actualice en Actualizar';

export const isBlank = value => value === undefined || value === null || String(value).trim() === '';

/** Whether a role (5.2.5 text) requires a number of years of experience. */
export const roleRequiresExperience = role => {
  const years = getRequiredExperienceYears(role);
  return Number.isInteger(years) && years > 0;
};

/**
 * The missing items of one row, in display order.
 * @param professional the fun_52 row
 * @param certificate the certificate as shown ({ id, date }: the row's own or the BD PROFESIONALES autofill)
 * @param postgraduateApplies POSTGRADO as shown (it excuses the specific experience)
 * @returns {string[]} values of MISSING
 */
export function missingDataOf(professional, { certificate, postgraduateApplies } = {}) {
  const shown = certificate || { id: professional?.registration_certificate_id, date: professional?.registration_certificate_date };
  const missing = [];
  if (isBlank(professional?.registration)) missing.push(MISSING.REGISTRATION);
  if (isBlank(professional?.registration_date)) missing.push(MISSING.REGISTRATION_DATE);
  if (isBlank(shown.id) || isBlank(shown.date)) missing.push(MISSING.CERTIFICATE);
  if (roleRequiresExperience(professional?.role) && !postgraduateApplies && isBlank(professional?.expirience)) {
    missing.push(MISSING.EXPERIENCE);
  }
  return missing;
}

/** "<ROL> — <NOMBRE>: matrícula, ..." for every row with something missing. */
export function missingDataLines(rows) {
  return (rows || [])
    .filter(row => row.missing.length)
    .map(({ professional, missing }) => {
      const name = `${professional?.name || ''} ${professional?.surname || ''}`.trim() || 'Sin nombre';
      return { id: professional?.id, text: `${professional?.role || 'Sin rol'} — ${name}: ${missing.join(', ')}` };
    });
}
