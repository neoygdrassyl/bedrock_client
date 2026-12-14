import { DiasHabilesColombia } from '@/shared/utils/BusinessDaysCol';
import { formatLongDate, toIsoDate } from '../reconocimiento/format';

const calendar = new DiasHabilesColombia();

/** Business days to file appeals against the resolution, counted from the day after notification. */
export const EXECUTORY_TERM_DAYS = 10;

/**
 * Dates printed by the desisted executory act.
 * - Without a waiver, the act becomes final on the 10th business day after the notification
 *   (the notification day itself is not counted).
 * - With a waiver of the terms, it becomes final on the waiver date.
 * - It is issued on the next business day after it becomes final.
 * Returns '' for every date that cannot be computed yet.
 */
export function executoryDates({ notifiedOn, waived, waivedOn }) {
  const notified = toIsoDate(notifiedOn);
  const termEnd = notified ? calendar.sumarDiasHabiles(notified, EXECUTORY_TERM_DAYS) : '';
  const executoryOn = waived ? toIsoDate(waivedOn) : termEnd;
  const issuedOn = executoryOn ? calendar.siguienteDiaHabil(executoryOn) : '';
  return { termEnd, executoryOn, issuedOn };
}

/** Problems that block the document. An empty list means the dates can be printed. */
export function executoryProblems({ resolutionDate, notifiedOn, waived, waivedOn }) {
  const resolution = toIsoDate(resolutionDate);
  const notified = toIsoDate(notifiedOn);
  const waiver = toIsoDate(waivedOn);
  const { termEnd } = executoryDates({ notifiedOn, waived, waivedOn });
  const problems = [];
  if (!resolution) problems.push('El sistema no tiene la fecha de la resolución. Regístrela en la resolución del expediente antes de generar la ejecutoria.');
  if (!notified) problems.push('Ingrese la fecha de notificación.');
  if (resolution && notified && notified < resolution) problems.push('La fecha de notificación no puede ser anterior a la fecha de la resolución.');
  if (waived && !waiver) problems.push('Ingrese la fecha de renuncia a términos.');
  if (waived && waiver && notified && waiver < notified) problems.push('La fecha de renuncia a términos no puede ser anterior a la fecha de notificación.');
  if (waived && waiver && termEnd && waiver > termEnd) problems.push(`La fecha de renuncia a términos no puede ser posterior al fin de términos (${formatLongDate(termEnd)}).`);
  return problems;
}
