// Autofill of the "Experiencia > Postgrado" column from BD PROFESIONALES.
//
// Same policy as the validity certificate autofill (registryValidityAutofill): only expedientes radicated on or after
// REGISTRY_VALIDITY_AUTOFILL_SINCE take it (registryAutofillApplies); historic ones keep what their FUN 5.2 rows say and
// the registry is not asked. A row whose own POSTGRADO is already APLICA keeps it; a row still at NO APLICA (the
// column's default) shows APLICA when a registry postgraduate qualifies its role. Nothing is written on view: the value
// becomes the row's own only when the lawyer saves the edit form.

const isTrue = value => value === true || value === 1 || value === '1' || value === 'true';

/** The row's own POSTGRADO (5.2.11.5); rows saved before the column existed read the legacy count. */
export const ownPostgraduateApplies = professional => (
  professional?.postgraduate_applicable === undefined || professional?.postgraduate_applicable === null
    ? Number(professional?.postgraduate) > 0
    : isTrue(professional.postgraduate_applicable)
);

/** The registry judgment the row shows instead of its own NO APLICA, or null. */
export function registryPostgraduateFor(professional, registryPostgraduates) {
  if (!professional?.id || ownPostgraduateApplies(professional)) return null;
  const entry = registryPostgraduates?.[String(professional.id)];
  return entry?.applies ? entry : null;
}

/** The registry judgment of a row that does NOT apply only because of foreign degrees not validated, or null. */
export function registryUnvalidatedFor(professional, registryPostgraduates) {
  if (!professional?.id || ownPostgraduateApplies(professional)) return null;
  const entry = registryPostgraduates?.[String(professional.id)];
  return entry && !entry.applies && entry.unvalidated?.length ? entry : null;
}

const degreeText = degree => `${degree.typeLabel}: ${degree.name} (área ${degree.areaLabel}${degree.foreign ? ', extranjero convalidado' : ''})`;

/** "MAESTRÍA: Maestría en Geotecnia (área Geotecnia)", several separated by semicolons. */
export const qualifyingDegreesText = entry => (entry?.degrees || []).map(degreeText).join('; ');

/** The tooltip of a POSTGRADO shown from the registry. */
export function registryPostgraduateHint(entry) {
  return `Tomado de BD PROFESIONALES: ${qualifyingDegreesText(entry)}. Se guarda en el expediente al actualizar el profesional.`;
}

/** Why the foreign degrees of a row do not count. */
export function unvalidatedPostgraduateHint(entry) {
  const names = (entry?.unvalidated || []).map(degree => `${degree.typeLabel}: ${degree.name} (área ${degree.areaLabel})`).join('; ');
  return `BD PROFESIONALES: ${names}. Es un postgrado extranjero sin convalidar; no habilita el rol.`;
}
