import { useMemo, useRef, useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import { infoCud } from '@/shared/config/jsons/vars';
import { logError } from '@/shared/observability/logger';
import { swalClose, swalConfirm, swalError, swalInfo, swalProgressPDF, swalSuccess, swalUpdateProgress } from '@/shared/utils/swalAdapter';
import EXP_RES_2 from '../exp_res_2.component';
import { buildPeople } from '../reconocimiento/autofill';
import { readPredial } from '../reconocimiento/eligibility';
import { formatLongDate, toIsoDate } from '../reconocimiento/format';
import { AUTHENTICITY_OPTIONS, measureHeader, recognitionMargins, SIGNATURE_OPTIONS } from '../reconocimiento/layout';
import { parseStoredJson } from '../reconocimiento/state';
import { DESISTED_MODEL, downloadDesistedPdf, fetchCuraduriaInfo, saveDesistedValues } from './api';
import { buildDesistedDocument, legalPot, missingValues } from './buildDesistedDocument';
import { executoryDates, executoryProblems } from './desistedDates';
import { readDesistedValues } from './desistedRecord';
import { propertyAddress, propertyRegistration } from '@/shared/utils/propertyFields';

const NOT_FILLED = 'Sin diligenciar';
// The shared card styles give every control a fixed width, which overflows the narrow Firma
// box: its fields take the box width and the lists shrink to fit.
const FIT_FIELDS = { alignSelf: 'stretch', minWidth: 0 };
const FIT_LABEL = { flex: '0 0 5.5rem' };
const FIT_SELECT = { flex: '1 1 auto', minWidth: 0, maxWidth: 'none' };
const SIGNATURE_MISSING = 'Seleccione en Firma si se imprime Proyectado, Revisado o ambos.';

function readExpedition(record) {
  let reso = {};
  try {
    reso = parseStoredJson(record?.reso);
  } catch (error) {
    logError('ui_load_failed', error, { module: 'desisted_executory_read' });
  }
  return {
    reso,
    values: readDesistedValues(reso),
    // Same source as the date of the resolution format (fRes).
    resolution: { number: String(record?.id_public ?? '').trim(), date: toIsoDate(reso.date) },
    pot: reso.pot || infoCud.pot,
  };
}

const sameValues = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Data of the act "EJECUTORIA MODELO DESISTIDO". `getAct` returns the text of the Modalidad
 * field of the parent panel, which the previous model of this act also printed.
 */
export default function DesistedExecutoryPanel({ currentItem, currentRecord, swaMsg, getAct, onSaved }) {
  const stored = useMemo(() => readExpedition(currentRecord), [currentRecord]);
  const [values, setValues] = useState(stored.values);
  const [seenValues, setSeenValues] = useState(stored.values);
  const [busy, setBusy] = useState('');
  const [preparedDocument, setPreparedDocument] = useState(null);
  const busyRef = useRef(false);
  const dirty = !sameValues(values, seenValues);

  // A newer record replaces what is on screen only when nothing has been typed.
  if (!sameValues(stored.values, seenValues) && !dirty) {
    setSeenValues(stored.values);
    setValues(stored.values);
  }

  const dates = executoryDates(values);
  const problems = executoryProblems({ resolutionDate: stored.resolution.date, ...values });
  const change = (key, value) => setValues((current) => ({ ...current, [key]: value }));

  const run = async (name, action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(name);
    try {
      await action();
    } catch (error) {
      logError('ui_action_failed', error, { module: `desisted_executory_${name}` });
      swalError({ title: swaMsg.generic_eror_title, text: error.response?.data?.message || error.message || swaMsg.generic_error_text, icon: 'warning' });
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  const save = async () => {
    const reso = await saveDesistedValues({ item: currentItem, expeditionId: currentRecord.id, values });
    setSeenValues(readDesistedValues(parseStoredJson(reso)));
    onSaved?.();
  };

  /** Everything printed, read when the document is built. */
  const documentInput = (info) => {
    const people = buildPeople(currentItem);
    const property = currentItem.fun_2 || {};
    return {
      officer: infoCud,
      act: String(getAct?.() ?? '').trim(),
      filingId: currentItem.id_public,
      resolution: stored.resolution,
      property: { predial: readPredial(currentItem), matricula: propertyRegistration(property), direccion: propertyAddress(property), barrio: property.barrio },
      holders: people.holders,
      dates,
      pot: stored.pot,
      agreement: legalPot(info.pot, stored.pot),
      reviewer: info.reviewer,
      signature: values.signature,
      authenticity: values.authenticity,
    };
  };

  const buildFinal = (info) => {
    const html = buildDesistedDocument(documentInput(info));
    return { html, margins: recognitionMargins(measureHeader(html)), filename: `Ejecutoria ${currentItem.id_public}.pdf`, documentType: DESISTED_MODEL };
  };

  /** Reviewer and POT agreement. Without them the person decides whether to continue. */
  const loadInfo = async () => {
    try {
      return await fetchCuraduriaInfo({ item: currentItem });
    } catch (error) {
      logError('ui_action_failed', error, { module: 'desisted_executory_curaduria_info' });
      const result = await swalConfirm({
        title: 'DATOS DE LA CURADURÍA NO DISPONIBLES',
        text: 'No fue posible leer del servidor el abogado revisor ni el acuerdo del POT. Si continúa, no se imprimirán las líneas Proyectado/Revisado y el texto usará el POT del encabezado.',
        confirmButtonText: 'Continuar',
      });
      return result.isConfirmed ? { reviewer: '', pot: null } : null;
    }
  };

  const blockers = (info) => [
    ...problems,
    ...missingValues(documentInput(info)).map((label) => `Falta en el sistema: ${label}.`),
    ...(values.signature ? [] : [SIGNATURE_MISSING]),
  ];

  const handleSave = () => run('save', async () => {
    await save();
    swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text });
  });

  const handleDownload = () => run('download', async () => {
    if (problems.length || !values.signature) {
      await swalInfo({ title: 'FALTAN DATOS', text: [...problems, ...(values.signature ? [] : [SIGNATURE_MISSING])].join(' '), icon: 'warning' });
      return;
    }
    if (preparedDocument) {
      const result = await swalConfirm({
        title: 'DOCUMENTO ABIERTO EN EL EDITOR',
        text: 'DESCARGAR PDF usa los datos del formulario y no incluye los cambios hechos en el editor. Para incluirlos, use «Descargar PDF» dentro del editor.',
        confirmButtonText: 'Descargar desde el formulario',
      });
      if (!result.isConfirmed) return;
    }
    const info = await loadInfo();
    if (!info) return;
    const missing = blockers(info);
    if (missing.length) {
      await swalInfo({ title: 'FALTAN DATOS', text: missing.join(' '), icon: 'warning' });
      return;
    }
    swalProgressPDF({ title: 'Generando PDF' });
    swalUpdateProgress(30, 'Guardando datos...');
    // The printed dates must be the ones stored with the expediente.
    await save();
    swalUpdateProgress(50, 'Generando PDF en el servidor...');
    await downloadDesistedPdf({ ...buildFinal(info), onDownloadProgress: () => swalUpdateProgress(90, 'Descargando archivo...') });
    swalClose();
  });

  const handleEdit = () => run('edit', async () => {
    if (preparedDocument) {
      const result = await swalConfirm({
        title: 'REEMPLAZAR DOCUMENTO',
        text: 'Ya hay un documento abierto en el editor. Si continúa, se perderán los cambios que haya hecho en él.',
        confirmButtonText: 'Reemplazar',
      });
      if (!result.isConfirmed) return;
    }
    const info = await loadInfo();
    if (!info) return;
    const missing = blockers(info);
    if (missing.length) {
      const result = await swalConfirm({
        title: 'FALTAN DATOS',
        text: `${missing.join(' ')} Puede completarlos en el editor; aparecen resaltados.`,
        confirmButtonText: 'Abrir editor',
      });
      if (!result.isConfirmed) return;
    }
    setPreparedDocument(buildFinal(info));
  });

  const isBusy = Boolean(busy);
  const shownDate = (date) => (date ? formatLongDate(date) : NOT_FILLED);

  return (
    <>
      <div className="pdf-config clean-ui card p-3 shadow-sm pdf-edit" style={{ '--number-w': '150px' }} data-testid="desisted-executory-panel">
        <div className="row-equal">
          <section className="card-box">
            <header className="card-title">Resolución y notificación</header>
            <div className="fields vertical">
              <div className="field">
                <label className="field_label" htmlFor="eje-des-resolution-date">Fecha de resolución</label>
                <input id="eje-des-resolution-date" type="text" className={`form-control form-control-sm ${stored.resolution.date ? '' : 'text-danger fw-semibold'}`} value={shownDate(stored.resolution.date)} readOnly disabled />
              </div>
              <div className="field">
                <label className="field_label" htmlFor="eje-des-notified">Fecha de notificación <span className="text-danger">*</span></label>
                <input id="eje-des-notified" type="date" className="form-control form-control-sm" value={values.notifiedOn} required aria-invalid={!values.notifiedOn} disabled={isBusy} onChange={(event) => change('notifiedOn', event.target.value)} />
              </div>
            </div>
          </section>

          <section className="card-box">
            <header className="card-title">Renuncia a términos</header>
            <div className="fields vertical">
              <label className="field" htmlFor="eje-des-waived">
                <span className="field_label">Renuncia a términos</span>
                <input id="eje-des-waived" type="checkbox" className="form-check-input" checked={values.waived} disabled={isBusy} onChange={(event) => setValues((current) => ({ ...current, waived: event.target.checked, waivedOn: event.target.checked ? current.waivedOn : '' }))} />
              </label>
              {values.waived && (
                <div className="field">
                  <label className="field_label" htmlFor="eje-des-waived-on">Fecha de renuncia a términos <span className="text-danger">*</span></label>
                  <input id="eje-des-waived-on" type="date" className="form-control form-control-sm" value={values.waivedOn} required aria-invalid={!values.waivedOn} disabled={isBusy} onChange={(event) => change('waivedOn', event.target.value)} />
                </div>
              )}
            </div>
          </section>

          <section className="card-box">
            <header className="card-title">Fechas calculadas</header>
            <div className="fields vertical">
              <div className="field">
                <label className="field_label" htmlFor="eje-des-executory">Ejecutoria (fin de términos)</label>
                <input id="eje-des-executory" type="text" className="form-control form-control-sm" value={shownDate(dates.executoryOn)} readOnly disabled />
              </div>
              <div className="field">
                <label className="field_label" htmlFor="eje-des-issued">Fecha de expedición</label>
                <input id="eje-des-issued" type="text" className="form-control form-control-sm" value={shownDate(dates.issuedOn)} readOnly disabled />
              </div>
            </div>
          </section>

          <section className="card-box">
            <header className="card-title">Firma</header>
            <div className="fields vertical" style={FIT_FIELDS}>
              <div className="field">
                <label className="field_label" style={FIT_LABEL} htmlFor="eje-des-signature">Firma <span className="text-danger">*</span></label>
                <select id="eje-des-signature" className="form-select form-select-sm" style={FIT_SELECT} value={values.signature} aria-invalid={!values.signature} disabled={isBusy} onChange={(event) => change('signature', event.target.value)}>
                  <option value="">— Seleccione —</option>
                  {SIGNATURE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="field_label" style={FIT_LABEL} htmlFor="eje-des-authenticity">Autenticidad</label>
                <select id="eje-des-authenticity" className="form-select form-select-sm" style={FIT_SELECT} value={values.authenticity} disabled={isBusy} onChange={(event) => change('authenticity', event.target.value)}>
                  {AUTHENTICITY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </div>
            </div>
          </section>
        </div>

        <p className="text-muted small mt-3 mb-0 text-center">
          {values.waived
            ? 'Con renuncia a términos, la ejecutoria es la fecha de la renuncia. La expedición es el día hábil siguiente.'
            : 'La ejecutoria es el décimo día hábil después de la notificación. La expedición es el día hábil siguiente.'}
          {dirty && <span className="ms-2 fw-semibold text-warning-emphasis">Hay cambios sin guardar.</span>}
        </p>
        {problems.length > 0 && (
          <ul className="text-danger small mt-2 mb-0 text-start" role="status">
            {problems.map((text) => <li key={text}>{text}</li>)}
          </ul>
        )}
      </div>

      <hr />
      <div className="row text-center">
        <div className="col">
          <Button size="sm" className="my-3" disabled={isBusy} onClick={handleSave}><Icon name="share-square" size={16} /> {busy === 'save' ? 'GUARDANDO...' : 'GUARDAR CAMBIOS'}</Button>
        </div>
        <div className="col">
          <Button size="sm" variant="outline" className="my-3" disabled={isBusy} onClick={handleEdit}><Icon name="edit" size={16} className="me-2" />{busy === 'edit' ? 'PREPARANDO...' : 'Editar PDF'}</Button>
        </div>
        <div className="col">
          <Button size="sm" className="my-3" disabled={isBusy} onClick={handleDownload}><Icon name="file-pdf" size={16} className="me-2" />DESCARGAR PDF</Button>
        </div>
      </div>

      {preparedDocument && (
        <>
          <p role="note" className="text-muted small text-center">
            Los cambios hechos en el editor no se guardan en Dovela. Descargue el PDF desde el editor antes de salir.
          </p>
          <EXP_RES_2 preparedDocument={preparedDocument} swaMsg={swaMsg} currentItem={currentItem} currentModel={DESISTED_MODEL} />
        </>
      )}
    </>
  );
}
