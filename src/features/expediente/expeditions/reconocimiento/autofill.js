import { DiasHabilesColombia } from '@/shared/utils/BusinessDaysCol';
import { formsParser1 } from '@/shared/config/customClasses/typeParse';
import { findByVersion, findRequest, parseRequestTypes, readPredial, RECOGNITION_TYPE, requestRowProblems } from './eligibility';
import { toIsoDate } from './format';
import { richTextToPlainText } from '@/shared/utils/richTextBlockNote';
import { parseStoredJson } from './state';
import { propertyAddress, propertyRegistration } from '@/shared/utils/propertyFields';

const businessDays = new DiasHabilesColombia();
const PLANNING_TERM_DAYS = 10;
const CORRECTIONS_TERM_DAYS = 30;
const CORRECTIONS_EXTENSION_DAYS = 15;
const OTHER_VERSION_NOTE = 'El dato es de otra versión del expediente. Verifíquelo.';
// Position of each answer inside the comma-joined fun_law.report_data.
const REPORT = { filedOn: 2, filingNumber: 3, replyNumber: 5, replyDocument: 6, length: 7 };

const PLANNING_KEYS = ['cubPlan', 'webPlan', 'fWeb', 'gdt', 'fGdt'];

const clean = (value) => String(value ?? '').trim();
const unique = (values) => [...new Set(values.map(clean).filter(Boolean))];
const automatic = (value, origin) => ({ value: clean(value), origin });
const toConfirm = (value, origin, note) => ({ value: clean(value), origin, note, confirm: true });
const unavailable = (note) => ({ value: '', note });

function safeJson(value) {
  try {
    return parseStoredJson(value);
  } catch {
    return {};
  }
}

/** Dates of the current version or, when it has none, those of any other one. */
function readClock(item, version, state) {
  const clocks = (item.fun_clocks || []).filter((clock) => Number(clock?.state) === state && toIsoDate(clock.date_start));
  const current = clocks.filter((clock) => Number(clock.version) === Number(version));
  const used = current.length ? current : clocks;
  return {
    dates: unique(used.map((clock) => toIsoDate(clock.date_start))),
    otherVersion: !current.length && clocks.length > 0,
  };
}

function fromClock(item, version, state, origin, confirmNote) {
  const { dates, otherVersion } = readClock(item, version, state);
  if (dates.length > 1) return unavailable(`Hay varias fechas registradas en ${origin}. Ingrese la que corresponde.`);
  if (!dates.length) return unavailable(`Sin fecha en ${origin}.`);
  if (otherVersion) return toConfirm(dates[0], `${origin}, otra versión`, [OTHER_VERSION_NOTE, confirmNote].filter(Boolean).join(' '));
  return confirmNote ? toConfirm(dates[0], origin, confirmNote) : automatic(dates[0], origin);
}

/** A second state with two meanings makes the channel ambiguous, so nothing is suggested. */
function fromEmailNotification(item, version, personalState, sharedState, origin) {
  const personal = readClock(item, version, personalState);
  const shared = readClock(item, version, sharedState);
  const hasCurrentPersonal = personal.dates.length > 0 && !personal.otherVersion;
  if (shared.dates.length && !(hasCurrentPersonal && shared.otherVersion)) {
    return unavailable('Hay una comunicación o aviso registrado. Ingrese la fecha del correo electrónico.');
  }
  return fromClock(item, version, personalState, origin, 'Confirme que la notificación fue por correo electrónico.');
}

function termSource(item, version) {
  const extension = readClock(item, version, 34);
  if (extension.dates.length && !extension.otherVersion) return toConfirm('45', 'Tiempos', 'Hay una prórroga de correcciones registrada.');
  return toConfirm('30', 'Tiempos', extension.otherVersion
    ? 'Hay una prórroga de correcciones solo en otra versión, así que no se aplicó.'
    : 'No hay una prórroga de correcciones registrada.');
}

function delineationSource(taxes) {
  const pairs = [[taxes.del_pay, taxes.del_number], [taxes.muni_deli, taxes.id_payment_4]]
    .map((pair) => pair.map(clean))
    .filter(([amount, receipt]) => Number(amount) > 0 && receipt);
  const distinct = pairs.filter((pair, index) => pairs.findIndex((other) => other.join('|') === pair.join('|')) === index);
  if (distinct.length !== 1) {
    const note = distinct.length ? 'Hay dos pagos de delineación diferentes. Ingrese el valor y el recibo que corresponden.' : 'No hay un valor con su recibo.';
    return { vImp: unavailable(note), rImp: unavailable(note) };
  }
  const [amount, receipt] = distinct[0];
  return {
    vImp: toConfirm(amount, 'Expedición, pagos', 'Confirme que el valor y el recibo corresponden al mismo pago.'),
    rImp: toConfirm(receipt, 'Expedición, pagos', 'Confirme que el valor y el recibo corresponden al mismo pago.'),
  };
}

function stampSource(taxes) {
  const base = Number(taxes.uis);
  if (!base) return unavailable('Sin valor registrado en Expedición, pagos.');
  const percentage = clean(taxes.id_payment_2_p);
  if (percentage && Number(percentage) !== 0) {
    return unavailable(`El valor registrado tiene un porcentaje adicional (${percentage} %). Ingrese el total pagado.`);
  }
  return toConfirm(taxes.uis, 'Expedición, pagos', 'Confirme que es el total pagado.');
}

function planningReport(item) {
  const raw = clean(item.fun_law?.report_data);
  const parts = raw ? raw.split(',').map(clean) : [];
  // A comma inside an answer shifts every later position, so the whole report is ignored.
  if (parts.length > REPORT.length) return { invalid: true, parts: [] };
  return { invalid: false, parts };
}

/** Holders as the identification considerando prints them: "NAME, identificado(a) con C.C./NIT N° X". */
function holdersSource(item) {
  const holders = buildPeople(item).holders
    .filter((holder) => holder.name)
    .map((holder) => (holder.document ? `${holder.name}, identificado(a) con C.C./NIT N° ${holder.document}` : holder.name));
  if (!holders.length) return unavailable('Sin titulares registrados.');
  const joined = holders.length > 1 ? `${holders.slice(0, -1).join('; ')} y ${holders[holders.length - 1]}` : holders[0];
  return toConfirm(joined, 'Titulares', 'Ajuste el tipo de documento (C.C. o NIT) de cada titular.');
}

/**
 * «Tipo y modalidad» of a 1.1 row exactly as the rest of the system prints it (formsParser1):
 * "LICENCIA DE CONSTRUCCION, MODIFICACION DE LICENCIA VIGENTE, MODIFICACION".
 */
export function describeRequest(request) {
  if (!parseRequestTypes(request?.tipo).length) return '';
  return formsParser1(request).trim();
}

function actSource(item, version) {
  const text = describeRequest(findRequest(item, version));
  if (!text) return unavailable('El numeral 1.1 de esta versión está vacío. Escriba el tipo y la modalidad.');
  return requestRowProblems(item, version).conflict
    ? toConfirm(text, 'FUN 1 (tipo y modalidad)', 'Esta versión tiene varias filas del numeral 1.1 con tipos diferentes. Confirme el texto.')
    : automatic(text, 'FUN 1 (tipo y modalidad)');
}

/** Values that depend on other fields, computed with the values currently on screen. */
function derivedSources(values) {
  const notified = toIsoDate(values.fNotif);
  const term = Number(values.plazo);
  const filed = toIsoDate(values.fWeb);
  const replied = toIsoDate(values.fGdt);
  const derived = {};
  derived.fLim = notified && term
    ? toConfirm(businessDays.sumarDiasHabiles(notified, term), 'Cálculo de días hábiles', `${term} días hábiles desde el día siguiente a la notificación del acta.`)
    : unavailable('Se calcula con la fecha de notificación y el término para corregir.');
  // The corrections extension adds fifteen (15) business days to the base thirty (30).
  derived.fLimProrCorr = notified
    ? toConfirm(businessDays.sumarDiasHabiles(notified, CORRECTIONS_TERM_DAYS + CORRECTIONS_EXTENSION_DAYS), 'Cálculo de días hábiles', `${CORRECTIONS_TERM_DAYS + CORRECTIONS_EXTENSION_DAYS} días hábiles desde el día siguiente a la notificación del acta. Confirme contra el oficio que concede la prórroga.`)
    : unavailable('Se calcula con la fecha de notificación del acta.');

  const limit = filed && businessDays.sumarDiasHabiles(filed, PLANNING_TERM_DAYS);
  const delay = limit && replied ? businessDays.contarDiasHabiles(limit, replied) : 0;
  derived.dRet = delay > 0
    ? toConfirm(String(delay), 'Cálculo de días hábiles', `Supone ${PLANNING_TERM_DAYS} días hábiles desde el día siguiente a la radicación ante Planeación. La curaduría debe definir esta regla.`)
    : unavailable('Ingrese el retardo o desmarque «La respuesta fue extemporánea».');
  return derived;
}

const DESIST_REASONS = ['101', '102', '103', '104', '105'];
const SAVED_RESOLUTION = 'Resolución guardada';

/**
 * Data of the desisted resolution, from the same sources as its previous form: the applicant of
 * 5.3 of this version, the predial number without dashes, and the reason (reso.primero_3) and
 * reviewing lawyer of the legal review. A lawyer typed in the panel is a field override, so it
 * wins over this one. The desisted date is the one of state -6 in Tiempos, as in the previous PDF.
 */
/**
 * Lawyer of the legal review (record_law.worker_name): the one of this version or, when it has
 * none, the one of the latest version that has a name.
 */
export function legalReviewerSource(rows, version) {
  const named = (Array.isArray(rows) ? rows : []).filter((row) => clean(row?.worker_name));
  const current = named.find((row) => Number(row.version) === Number(version));
  if (current) return automatic(current.worker_name, 'Inf. Jurídico (abogado asignado)');
  const latest = named.reduce((best, row) => (!best || Number(row.version) > Number(best.version) ? row : best), null);
  if (latest) return automatic(latest.worker_name, `Inf. Jurídico, versión ${latest.version} (abogado asignado)`);
  return unavailable('El informe jurídico no tiene un abogado asignado.');
}

/**
 * Project description of the architectural review (Inf. Arq, step s33, second value), the same
 * text the general format prints in article 4.
 */
function projectDescription(item, version) {
  const steps = (item.record_arc_steps || []).filter((step) => step?.id_public === 's33');
  const step = steps.find((entry) => Number(entry.version) === Number(version)) || steps[0];
  const text = clean(richTextToPlainText(String(step?.value ?? '').split(';')[1] || ''));
  if (!text) return unavailable('Sin descripción en Inf. Arq.');
  const origin = Number(step.version) === Number(version) ? 'Inf. Arq (descripción)' : 'Inf. Arq (descripción), otra versión';
  return toConfirm(text, origin, 'Confirme que corresponde a lo solicitado.');
}

function desistedSources(item, version, reso, legalRows) {
  const applicant = findByVersion(item.fun_53s, version) || {};
  const savedReason = clean(reso.primero_3);
  return {
    solicitante: automatic([applicant.name, applicant.surname].map(clean).filter(Boolean).join(' '), 'Actualizar, 5.3'),
    docSolicitante: automatic(applicant.id_number, 'Actualizar, 5.3'),
    calidadSolicitante: automatic(applicant.role, 'Actualizar, 5.3'),
    predialDes: automatic(readPredial(item).replaceAll('-', ''), 'Actualizar, predio'),
    fDesist: fromClock(item, version, -6, 'Tiempos (desistimiento)'),
    ...(DESIST_REASONS.includes(savedReason) ? { motivo: automatic(savedReason, SAVED_RESOLUTION) } : {}),
    descripcionProyecto: projectDescription(item, version),
    abogadoRevisor: legalReviewerSource([...(legalRows || []), ...(item.record_law ? [item.record_law] : [])], version),
  };
}

/**
 * Maps expediente data to template fields. A result never includes values taken from the
 * Word example. `overrides` are only used to compute dependent dates.
 */
export function buildSources({ item, version, types, expedition, overrides = {}, legalRows = [] }) {
  const property = item.fun_2 || {};
  const taxes = safeJson(expedition?.taxes);
  const sign = clean(item.fun_law?.sign).split(',');
  const formSignDate = toIsoDate(sign[1]);
  const filing = findByVersion(item.fun_cs, version);
  const neighbours = item.fun_3s || [];
  const neighbourDates = unique(neighbours.map((neighbour) => toIsoDate(neighbour.alerted)));
  const report = planningReport(item);
  const reportNote = report.invalid ? 'El reporte de Planeación tiene comas adicionales y no se puede leer con seguridad.' : 'Sin dato en el reporte de Planeación.';
  const replyDocument = (item.fun_6s || []).find((document) => Number(document?.id) > 0 && String(document.id) === report.parts[REPORT.replyDocument]);
  const viabilityDate = fromClock(item, version, 61, 'Tiempos (viabilidad)', 'Confirme la fecha del concepto.');
  const savedViability = toIsoDate(expedition?.date);
  let fViab = viabilityDate;
  if (viabilityDate.value && savedViability && savedViability !== viabilityDate.value) {
    fViab = { ...viabilityDate, note: `${viabilityDate.note} Expedición tiene otra fecha (${savedViability}).` };
  } else if (!viabilityDate.value && savedViability && !readClock(item, version, 61).dates.length) {
    fViab = toConfirm(savedViability, 'Expedición (acto de trámite)', 'Confirme la fecha del concepto.');
  }

  const extensionStart = fromClock(item, version, 400, 'Tiempos (inicio de prórroga)');
  const extensionEnd = fromClock(item, version, 401, 'Tiempos (fin de prórroga)');
  const signClock = fromClock(item, version, 503, 'Tiempos (valla)');
  const invoices = unique([item.id_payment, taxes.id_payment_1]);

  const reportValue = (index, build) => (report.parts[index] ? build(report.parts[index]) : unavailable(reportNote));

  const sources = {
    fRad: automatic(toIsoDate(filing?.date), 'Radicación'),
    radicado: automatic(item.id_public, 'Expediente'),
    tipoModalidad: actSource(item, version),
    titulares: holdersSource(item),
    fLegal: fromClock(item, version, 5, 'Tiempos (legal y debida forma)'),
    predial: automatic(readPredial(item), 'Actualizar, predio'),
    matricula: automatic(propertyRegistration(property), 'Actualizar, predio'),
    direccion: automatic(propertyAddress(property), 'Actualizar, predio'),
    barrio: automatic(property.barrio, 'Actualizar, predio'),
    fValla: formSignDate ? automatic(formSignDate, 'Inf. Jur (valla)') : signClock,
    cubVec: automatic(unique(neighbours.flatMap((neighbour) => clean(neighbour.id_cub).split(','))).join(', '), 'Vecinos colindantes'),
    fVec: neighbourDates.length === 1
      ? toConfirm(neighbourDates[0], 'Vecinos colindantes', 'Es la fecha de citación registrada. Confirme que sea la del oficio.')
      : unavailable(neighbourDates.length ? 'Hay varias fechas de citación. Ingrese la del oficio.' : 'Sin fecha de citación.'),
    fActa: fromClock(item, version, 30, 'Tiempos (acta de observaciones)'),
    fNotif: fromEmailNotification(item, version, 32, 33, 'Tiempos (notificación del acta)'),
    plazo: termSource(item, version),
    fCorr: fromClock(item, version, 35, 'Tiempos (radicación de correcciones)'),
    fSolProrCorr: fromClock(item, version, 34, 'Tiempos (prórroga de correcciones)', 'Confirme que sea la fecha en que se radicó la solicitud de prórroga.'),
    fIniP: extensionStart,
    fFinP: extensionEnd,
    cubViab: automatic(expedition?.cub1, 'Expedición (acto de trámite)'),
    fViab,
    fComViab: fromEmailNotification(item, version, 56, 57, 'Tiempos (notificación de viabilidad)'),
    cubPlan: automatic(item.fun_law?.report_cub, 'Reporte de Planeación'),
    webPlan: reportValue(REPORT.filingNumber, (value) => toConfirm(value, 'Reporte de Planeación', 'Es un texto libre. Confirme que sea el número de radicado.')),
    fWeb: reportValue(REPORT.filedOn, (value) => automatic(toIsoDate(value), 'Reporte de Planeación')),
    gdt: reportValue(REPORT.replyNumber, (value) => automatic(value, 'Reporte de Planeación')),
    fGdt: toIsoDate(replyDocument?.date)
      ? toConfirm(toIsoDate(replyDocument.date), 'Documento de respuesta', 'Confirme que sea la fecha de recibo.')
      : unavailable('Sin fecha en el documento de respuesta.'),
    fact: automatic(invoices.join(', '), 'Expedición, pagos'),
    ...delineationSource(taxes),
    rComp: automatic(taxes.id_payment_3, 'Expedición, pagos'),
    vEst: stampSource(taxes),
    rEst: automatic(taxes.id_payment_2, 'Expedición, pagos'),
  };

  Object.assign(sources, desistedSources(item, version, safeJson(expedition?.reso), legalRows));

  if (extensionStart.value && extensionEnd.value) {
    const days = businessDays.contarDiasHabiles(extensionStart.value, extensionEnd.value, true);
    if (days > 0) sources.dPror = toConfirm(String(days), 'Cálculo de días hábiles', 'Cuenta el primer y el último día. Confirme contra el auto.');
  }

  // Planeación only takes part in reconocimientos, so its data cannot be trusted for other types.
  if (!types.includes(RECOGNITION_TYPE)) {
    PLANNING_KEYS.forEach((key) => { sources[key] = unavailable('Es un dato propio de los reconocimientos y el numeral 1.1 no incluye F.'); });
  }

  const current = (key) => (Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : sources[key]?.value);
  return {
    ...sources,
    ...derivedSources({ fNotif: current('fNotif'), plazo: current('plazo'), fWeb: current('fWeb'), fGdt: current('fGdt') }),
  };
}

/** Same people as the current `open` resolution, which leaves out legal representatives. */
export function buildPeople(item) {
  const fullName = (person) => [person?.name, person?.surname].map(clean).filter(Boolean).join(' ').toUpperCase();
  return {
    holders: (item.fun_51s || []).map((person) => ({ role: clean(person.role), name: fullName(person), document: clean(person.id_number) })),
    professionals: (item.fun_52s || []).map((person) => ({ role: clean(person.role), name: fullName(person), document: clean(person.registration) })),
  };
}
