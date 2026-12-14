import { AUTHENTICITY_OPTIONS, SIGNATURE_OPTIONS } from '../reconocimiento/layout';
import { toIsoDate } from '../reconocimiento/format';

/** Key inside expeditions.reso that holds the values typed for the desisted executory act. */
export const DESISTED_KEY = 'ejecutoria_desistida';

const DEFAULT_AUTHENTICITY = 'Original';
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const oneOf = (options, value, fallback) => (options.some((option) => option.value === value) ? value : fallback);

/** Saved values, checked and coerced because the column can be edited by other screens. */
export function readDesistedValues(reso) {
  const saved = isRecord(reso?.[DESISTED_KEY]) ? reso[DESISTED_KEY] : {};
  const waived = saved.waived === true;
  return {
    notifiedOn: toIsoDate(saved.notifiedOn),
    waived,
    waivedOn: waived ? toIsoDate(saved.waivedOn) : '',
    signature: oneOf(SIGNATURE_OPTIONS, saved.signature, ''),
    authenticity: oneOf(AUTHENTICITY_OPTIONS, saved.authenticity, DEFAULT_AUTHENTICITY),
  };
}

/** Same resolution with only the desisted executory values replaced. */
export function mergeDesistedValues(reso, values) {
  const clean = readDesistedValues({ [DESISTED_KEY]: values });
  return { ...(isRecord(reso) ? reso : {}), [DESISTED_KEY]: clean };
}
