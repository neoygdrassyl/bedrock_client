import EXPEDITION_SERVICE from '../../api/expedition.service';
import { downloadProtectedPdf } from '@/shared/utils/pdfDownload';
import { parseStoredJson } from '../reconocimiento/state';
import { mergeDesistedValues } from './desistedRecord';

export const DESISTED_MODEL = 'eje_des';

/**
 * Stores the typed values inside expeditions.reso. It starts from the latest stored resolution
 * and only replaces its own key, so values saved by other screens are kept.
 * Returns the reso column exactly as the database keeps it.
 */
export async function saveDesistedValues({ item, expeditionId, values }) {
  const { data: records } = await EXPEDITION_SERVICE.getRecord(item.id);
  const latest = (Array.isArray(records) ? records : []).find((entry) => Number(entry.id) === Number(expeditionId));
  if (!latest) throw new Error('No se encontró la expedición de este expediente.');
  const reso = mergeDesistedValues(parseStoredJson(latest.reso), values);
  const formData = new FormData();
  formData.set('reso', JSON.stringify(reso));
  const { data } = await EXPEDITION_SERVICE.update(expeditionId, formData);
  if (data !== 'OK') throw new Error('No fue posible guardar los datos de la ejecutoria.');
  return JSON.stringify(JSON.stringify(reso));
}

/**
 * The reviewer and the POT agreement quoted by the body only exist in the backend
 * configuration. gen_doc_eje is the endpoint the previous model of this act already used.
 */
export async function fetchCuraduriaInfo({ item }) {
  const formData = new FormData();
  formData.set('id', item.id);
  formData.set('record_version', 1);
  const { data } = await EXPEDITION_SERVICE.gen_doc_eje(formData);
  if (data?.status !== 'OK') throw new Error('No fue posible leer los datos de la curaduría.');
  return {
    reviewer: String(data?.curaduriaInfo?.law ?? '').trim(),
    pot: data?.curaduriaInfo?.pot || null,
  };
}

export function downloadDesistedPdf({ html, margins, filename, onDownloadProgress }) {
  return downloadProtectedPdf('/pdf-generate/generate-pdf', filename, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { html, margins, documentType: DESISTED_MODEL },
    onDownloadProgress,
  });
}
