import EXPEDITION_SERVICE from '../../api/expedition.service';
import RECORD_LAW_SERVICE from '../../api/record_law.service';
import { downloadProtectedPdf } from '@/shared/utils/pdfDownload';
import { findByVersion, RECOGNITION_MODEL } from './eligibility';
import { resolutiveSnapshot } from './resolutive';
import { mergeResolution, parseStoredJson, RESO_KEY, typedAct } from './state';
import { buildTechnicalModel, NO_TECHNICAL_TABLES } from './technicalTables';

async function fetchExpedition(item, expeditionId) {
  const { data } = await EXPEDITION_SERVICE.getRecord(item.id);
  const record = (Array.isArray(data) ? data : []).find((entry) => Number(entry.id) === Number(expeditionId));
  if (!record) throw new Error('No se encontró la expedición de este expediente.');
  return record;
}

/** Comparable snapshot of everything this format owns. */
export function ownedSnapshot(expedition, resoKey = RESO_KEY) {
  const reso = parseStoredJson(expedition.reso);
  return JSON.stringify({
    number: expedition.id_public || '',
    date: reso.date || '',
    type: reso.type || '',
    draft: reso[resoKey] || null,
  });
}

/**
 * Starts from the latest stored resolution and changes only the keys owned by this format.
 * - An empty number or date keeps the stored value.
 * - prev_id_public is never sent: without cub2 the backend would clear that column.
 * - A document is only issued with the saved resolutive values it was built with.
 * - The model is only sent when none is stored, so it never replaces another one.
 * - It is only saved while the stored model is still the one of the template.
 * Returns the stored columns exactly as the database keeps them.
 */
export async function saveResolution({ item, expeditionId, baseline, systemBaseline, template, draft, identity, pot, issue, legacy }) {
  const latest = await fetchExpedition(item, expeditionId);
  if ((latest.model || RECOGNITION_MODEL) !== template.model || ownedSnapshot(latest, template.resoKey) !== baseline) {
    throw new Error('La resolución cambió después de abrir esta pantalla. Cierre y vuelva a abrir el expediente antes de guardar.');
  }
  if (issue && resolutiveSnapshot(parseStoredJson(latest.reso)) !== systemBaseline) {
    throw new Error('Los textos guardados de la parte resolutiva cambiaron después de abrir esta pantalla. Cierre y vuelva a abrir el expediente antes de generar el documento.');
  }
  const number = identity.nRes.trim() || latest.id_public || '';
  const reso = mergeResolution(parseStoredJson(latest.reso), { template, draft, date: identity.fRes, pot, issue, legacy });
  const formData = new FormData();
  if (!latest.model) formData.set('model', template.model);
  if (number) formData.set('id_public', number);
  formData.set('reso', JSON.stringify(reso));
  const { data } = await EXPEDITION_SERVICE.update(expeditionId, formData);
  if (data !== 'OK') {
    throw new Error(data === 'ERROR_DUPLICATE' ? 'El consecutivo ya existe. Ingrese uno nuevo.' : 'No fue posible guardar la resolución.');
  }
  return { id_public: number || latest.id_public, reso: JSON.stringify(JSON.stringify(reso)) };
}

const normalizeNumber = (value) => {
  const text = String(value ?? '').trim().toUpperCase();
  return /^\d+$/.test(text) ? String(Number(text)) : text;
};

/**
 * Numbers restart every year, so a duplicate needs the same number and the same year.
 * The backend does not reject duplicates. This reads the existing full list, so call it only
 * when the number or the year has changed.
 */
export async function isNumberTaken({ expeditionId, number, date }) {
  const { data } = await EXPEDITION_SERVICE.getAll();
  if (!Array.isArray(data)) throw new Error('La lista de expediciones no es válida.');
  const wanted = normalizeNumber(number);
  return data.some((entry) => {
    if (Number(entry.id) === Number(expeditionId) || normalizeNumber(entry.id_public) !== wanted) return false;
    try {
      return String(parseStoredJson(entry.reso).date || '').slice(0, 4) === date.slice(0, 4);
    } catch {
      return false;
    }
  });
}

/**
 * gen_doc_res is the only source of the calculated area tables. Its texts and its own PDF are
 * ignored, so the payload only carries what that endpoint needs to calculate them. `model` stays
 * `open` for every template, because only that branch of the endpoint calculates the tables.
 */
export async function fetchTechnicalTables({ template, draft, item, version, identity, officer, pot }) {
  // The endpoint needs an architectural record of this version. Without it, no tables are
  // printed and the person is told. Any other failure must stop the document.
  if (!findByVersion([item.record_arc], version)) return { ...NO_TECHNICAL_TABLES, otherVersion: Boolean(item.record_arc?.version) };
  const formData = new FormData();
  const values = {
    id: item.id,
    record_version: version,
    model: RECOGNITION_MODEL,
    tipo: typedAct(draft),
    reso_id: identity.nRes,
    reso_date: identity.fRes,
    reso_state: template.header.state,
    reso_pot: pot,
    curaduria: officer.job,
    ciudad: officer.city,
  };
  Object.entries(values).forEach(([key, value]) => formData.set(key, value ?? ''));
  const { data } = await EXPEDITION_SERVICE.gen_doc_res(formData);
  if (data?.status !== 'OK') throw new Error('No fue posible calcular las tablas técnicas.');
  return buildTechnicalModel(template, data, version);
}

/** Version and lawyer of every legal review of the expediente (all versions). */
export async function fetchLegalReviewers(itemId) {
  const { data } = await RECORD_LAW_SERVICE.getRecord(itemId);
  if (!Array.isArray(data)) throw new Error('La lista de informes jurídicos no es válida.');
  return data.map((row) => ({ version: row?.version, worker_name: row?.worker_name || '' }));
}

export function downloadRecognitionPdf({ html, margins, filename, onDownloadProgress }) {
  return downloadProtectedPdf('/pdf-generate/generate-pdf', filename, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    data: { html, margins, documentType: RECOGNITION_MODEL },
    onDownloadProgress,
  });
}
