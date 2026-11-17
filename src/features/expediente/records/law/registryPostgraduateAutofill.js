// "Experiencia > Postgrado" (FUN 5.2.11.5) is automatic and read only: BD PROFESIONALES decides it and the server writes
// it (fun52-postgraduate-applicable on the backend). This module only decides what the grid SHOWS.
//
//   - Expedientes still in process (postgraduateAutomaticApplies: -1 <= fun_0.state < 100, the clocks rule, the same as
//     the backend lib/expediente-state), whatever their radication date: the registry judgment of the row
//     (GET /postgraduates/eligibility). When the
//     registry cannot be asked (an older backend, an error) or does not judge the row (no confident link), the stored
//     value is shown with "Sin validación de BD PROFESIONALES": APLICA is never invented.
//   - Closed expedientes (expedited, archived, desisted, denied, or without a state): the stored value, untouched, so
//     their legal decisions stay as they were. The validity certificate autofill keeps its own date rule
//     (registryValidityAutofill); it is a separate feature.
//   - A server without the feature (the eligibility API answers 404, ELIGIBILITY_MODE.LEGACY): the legal grid keeps the
//     old editable POSTGRADO and sends it, as before. Only in that mode does the client send postgraduate_applicable.

import { ELIGIBILITY_MODE } from '../../api/registryPostgraduateEligibility';
import { getRequiredExperienceYears } from './professionalResponsibility.constants';

const isTrue = value => value === true || value === 1 || value === '1' || value === 'true';

export const SOURCE = { REGISTRY: 'REGISTRY', STORED: 'STORED' };
export const CLOSED_HINT = 'Expediente cerrado: valor histórico';

const IN_PROCESS_FROM = -1;
const CLOSED_FROM = 100;

/** Whether an expediente with this fun_0.state takes the automatic POSTGRADO (in process); a missing state does not. */
export function postgraduateAutomaticApplies(state) {
  if (state === null || state === undefined || String(state).trim() === '') return false;
  const value = Number(state);
  return Number.isFinite(value) && value >= IN_PROCESS_FROM && value < CLOSED_FROM;
}
export const NO_VALIDATION = 'Sin validación de BD PROFESIONALES';

/** The row's stored POSTGRADO (5.2.11.5); rows saved before the column existed read the legacy count. */
export const ownPostgraduateApplies = professional => (
  professional?.postgraduate_applicable === undefined || professional?.postgraduate_applicable === null
    ? Number(professional?.postgraduate) > 0
    : isTrue(professional.postgraduate_applicable)
);

const degreeText = degree => `${degree.typeLabel}: ${degree.name} (área ${degree.areaLabel}${degree.foreign ? ', extranjero convalidado' : ''})`;
const listText = degrees => (degrees || []).map(degreeText).join('; ');

// Why a judged row does not apply.
function notApplyingReason(entry) {
  if (entry.unvalidated?.length) {
    return `Postgrado extranjero sin convalidar: ${(entry.unvalidated || []).map(degree => `${degree.typeLabel}: ${degree.name} (área ${degree.areaLabel})`).join('; ')}. No habilita el rol.`;
  }
  if (entry.otherAreas > 0) return 'Los postgrados registrados en BD PROFESIONALES no son de un área que habilite el rol.';
  return 'Sin postgrados registrados en BD PROFESIONALES que habiliten el rol.';
}

const stored = (professional, hint, reason) => ({
  applies: ownPostgraduateApplies(professional), source: SOURCE.STORED, hint, reason,
});

/**
 * What the POSTGRADO cell shows for a row.
 * @param professional the fun_52 row
 * @param automatic whether the expediente is in process (postgraduateAutomaticApplies)
 * @param registry the adapter answer ({ mode, entries }), undefined while loading
 * @returns {{ applies: boolean, source: 'REGISTRY'|'STORED', hint: string, reason: string }}
 *   reason: LEGADO | CERRADO | CARGANDO | SIN_VALIDACION | ROL_SIN_POSTGRADO | APLICA | NO_APLICA
 */
export function postgraduateStateOf(professional, { automatic, registry }) {
  if (registry?.mode === ELIGIBILITY_MODE.LEGACY) return stored(professional, '', 'LEGADO');
  if (!automatic) return stored(professional, CLOSED_HINT, 'CERRADO');
  if (registry === undefined) return stored(professional, 'Consultando BD PROFESIONALES…', 'CARGANDO');
  if (registry === null || registry.mode !== ELIGIBILITY_MODE.AUTOMATIC) return stored(professional, `${NO_VALIDATION}: no fue posible consultarla. Se muestra el valor registrado.`, 'SIN_VALIDACION');
  const entry = professional?.id ? registry.entries?.[String(professional.id)] : null;
  if (!entry) {
    if (getRequiredExperienceYears(professional?.role) === null) {
      return stored(professional, 'El rol no admite postgrado.', 'ROL_SIN_POSTGRADO');
    }
    return stored(professional, `${NO_VALIDATION}: el profesional no tiene un vínculo confiable. Se muestra el valor registrado.`, 'SIN_VALIDACION');
  }
  if (entry.applies) {
    return { applies: true, source: SOURCE.REGISTRY, hint: `BD PROFESIONALES: ${listText(entry.degrees)}.`, reason: 'APLICA' };
  }
  return { applies: false, source: SOURCE.REGISTRY, hint: notApplyingReason(entry), reason: 'NO_APLICA' };
}
