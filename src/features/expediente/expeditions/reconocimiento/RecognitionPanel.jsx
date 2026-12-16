import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import { logError } from '@/shared/observability/logger';
import { infoCud } from '@/shared/config/jsons/vars';
import { swalClose, swalConfirm, swalError, swalInfo, swalProgressPDF, swalSuccess, swalUpdateProgress } from '@/shared/utils/swalAdapter';
import FUN_SERVICE from '../../api/fun.service';
import EXP_RES_2 from '../exp_res_2.component';
import { downloadRecognitionPdf, fetchLegalReviewers, fetchTechnicalTables, isNumberTaken, ownedSnapshot, saveResolution } from './api';
import { buildPeople, buildSources } from './autofill';
import { buildRecognitionDocument } from './buildDocument';
import { RECOGNITION_MODEL, requestTypes } from './eligibility';
import { AUTHENTICITY_OPTIONS, measureHeader, PAGE_SIZE_OPTIONS, recognitionMargins, SIGNATURE_OPTIONS } from './layout';
import RecognitionField from './RecognitionField';
import RecognitionSection from './RecognitionSection';
import { buildDesistedResolutive, buildResolutive, resolutiveSnapshot, technicalNotices } from './resolutive';
import { fingerprint, formatLongDate } from './format';
import { addFreeText, buildSections, confirmSection, createDraft, editFreeText, getBlock, IDENTITY_KEYS, isBlockIncluded, isPartSelected, legacyValues, listPending, moveFreeText, parseStoredJson, removeFreeText, resolveFields, restoreBlock, templateFor, typedAct, usesLicenceWording, withFieldFacts, withSourceAct } from './state';
import { defaultTemplateFor } from './templates';
import './recognition.css';

function readRecord(expedition, model) {
  try {
    return readValidRecord(expedition, model);
  } catch (error) {
    logError('ui_load_failed', error, { module: 'recognition_resolution_read' });
    return { template: null, unknownTemplate: 'datos guardados que no se pueden leer' };
  }
}

/** Each model keeps its draft under the key of its own template, so they never mix. */
function readValidRecord(expedition, model) {
  const reso = parseStoredJson(expedition.reso);
  const resoKey = defaultTemplateFor(model).resoKey;
  const saved = reso[resoKey];
  const template = templateFor(saved, model);
  return {
    template,
    unknownTemplate: template ? '' : `${String(saved?.templateId ?? '') || 'sin identificador'}, versión ${String(saved?.templateVersion ?? '') || 'sin número'}`,
    draft: template ? createDraft(template, saved) : null,
    identity: { nRes: expedition.id_public || '', fRes: reso.date || '' },
    pot: reso.pot || infoCud.pot,
    // Issued with the previous format: a number or a date is saved, but no data of this format.
    issuedBefore: !saved && Boolean(expedition.id_public || reso.date),
    reso,
    systemSnapshot: resolutiveSnapshot(reso),
    snapshot: ownedSnapshot(expedition, resoKey),
  };
}

const RESOLUTIVE_ID = 'resolutiva';
const PAGE_WIDTH = (215.9 * 96) / 25.4; // px, the same as .rp-page

const omit = (object, key) => Object.fromEntries(Object.entries(object).filter(([entry]) => entry !== key));

function focusTarget(id) {
  const target = document.getElementById(id);
  if (!target) return;
  const details = target.closest('details');
  if (details) details.open = true;
  target.scrollIntoView({ block: 'center' });
  target.focus({ preventScroll: true });
  target.classList.remove('rp-flash');
  void target.offsetWidth; // restarts the animation
  target.classList.add('rp-flash');
}

/** Scale that shows the full page width in the preview. It does not change the PDF. */
function usePageScale() {
  const [scale, setScale] = useState(1);
  const previewRef = useRef(null);
  useEffect(() => {
    const preview = previewRef.current;
    if (!preview) return undefined;
    const observer = new ResizeObserver(() => {
      const { paddingLeft, paddingRight } = getComputedStyle(preview);
      const available = preview.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
      if (available > 0) setScale(Math.min(1, available / PAGE_WIDTH));
    });
    observer.observe(preview);
    return () => observer.disconnect();
  }, []);
  return { scale, previewRef };
}

/**
 * Mount with key={currentRecord.id} and one panel per model: the draft belongs to a single
 * expedition and model. `model` is 'open' (general format) or 'des' (desisted resolution).
 */
export default function RecognitionPanel({ model = RECOGNITION_MODEL, ...props }) {
  const initial = useMemo(() => readRecord(props.currentRecord, model), [props.currentRecord, model]);
  const current = defaultTemplateFor(model);
  if (!initial.template) {
    return (
      <div role="alert" className="my-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-start text-sm">
        Esta resolución usa una plantilla que no está disponible en esta versión de la aplicación ({initial.unknownTemplate}).
        No se puede editar ni generar con otra plantilla. Actualice la aplicación (plantilla disponible: {current.id}, versión {current.version}).
      </div>
    );
  }
  return <RecognitionForm key={`${initial.template.id}@${initial.template.version}`} {...props} initial={initial} />;
}

function RecognitionForm({ initial, active, currentItem, currentVersion, currentRecord, legalRecord, swaMsg, onSaved, onDocumentReady, onBusyChange }) {
  const { template } = initial;
  const version = currentItem.version ?? currentVersion;
  const types = useMemo(() => requestTypes(currentItem, version), [currentItem, version]);
  // What is edited and saved. `draft` below adds the automatic act text, which is never stored.
  const [storedDraft, setDraft] = useState(initial.draft);
  const [identity, setIdentity] = useState(initial.identity);
  const [baseline, setBaseline] = useState(initial.snapshot);
  const [seenSnapshot, setSeenSnapshot] = useState(initial.snapshot);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [technical, setTechnical] = useState(null);
  const [preparedDocument, setPreparedDocument] = useState(null);
  const [showRemoved, setShowRemoved] = useState(false);
  const { scale, previewRef } = usePageScale();
  const busyRef = useRef(false);
  const contextRef = useRef(null);
  const sourceRef = useRef(null);
  const checkedNumberRef = useRef(null);

  // The record prop can be older than a save made here, so only a new prop value is considered.
  // External changes are adopted when nothing is unsaved. Otherwise the old baseline makes the
  // next save stop instead of overwriting them.
  if (initial.snapshot !== seenSnapshot) {
    setSeenSnapshot(initial.snapshot);
    if (initial.snapshot !== baseline && !dirty && !busy) {
      setDraft(initial.draft);
      setIdentity(initial.identity);
      setBaseline(initial.snapshot);
    }
  }

  const context = `${active}|${currentItem.id}|${currentRecord.id}|${version}`;
  useEffect(() => {
    contextRef.current = context;
    return () => { contextRef.current = null; };
  }, [context]);

  // The model and the format cannot change while an action is running.
  useEffect(() => {
    onBusyChange?.(Boolean(busy));
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);

  // The tables belong to the data they were calculated with. The object itself is compared
  // because a refresh keeps the same ids.
  useEffect(() => {
    sourceRef.current = currentItem;
    setTechnical(null);
  }, [currentItem]);

  // The desisted resolution suggests the lawyer of the legal review of this version.
  const [legalRows, setLegalRows] = useState([]);
  const needsReviewer = Boolean(template.reviewedBy);
  useEffect(() => {
    if (!active || !needsReviewer) return undefined;
    let current = true;
    fetchLegalReviewers(currentItem.id)
      .then((rows) => { if (current) setLegalRows(rows); })
      .catch((error) => logError('ui_load_failed', error, { module: 'recognition_resolution_reviewer' }));
    return () => { current = false; };
  }, [active, needsReviewer, currentItem.id]);
  const sources = useMemo(
    () => buildSources({ item: currentItem, version, types, expedition: currentRecord, overrides: storedDraft.overrides, legalRows }),
    [currentItem, version, types, currentRecord, storedDraft.overrides, legalRows],
  );
  const sourceAct = sources.tipoModalidad?.value;
  const actDraft = useMemo(() => withSourceAct(storedDraft, sourceAct), [storedDraft, sourceAct]);
  const people = useMemo(() => buildPeople(currentItem), [currentItem]);
  const fields = useMemo(() => resolveFields(template, actDraft, sources, identity), [template, actDraft, sources, identity]);
  // Fields such as the reason of the desisted resolution choose which texts are printed.
  const draft = useMemo(() => withFieldFacts(actDraft, template, fields), [actDraft, template, fields]);
  const isDesisted = template.resolutive === 'desisted';
  // The property printed by the considerandos is compared with the one in article 1.
  const propertyBlock = template.blocksById.get('radicacion');
  const printsProperty = !isDesisted && draft.order.includes(propertyBlock.id) && isBlockIncluded(draft, propertyBlock) && isPartSelected(draft, propertyBlock.parts[0]);
  const [predial, matricula, direccion, barrio] = ['predial', 'matricula', 'direccion', 'barrio'].map((key) => fields[key]?.value);
  const licence = usesLicenceWording(draft);
  const resolutive = useMemo(() => (isDesisted ? buildDesistedResolutive({ officer: infoCud }) : buildResolutive({
    template,
    item: currentItem,
    version,
    types,
    reso: initial.reso,
    legalRecord,
    people,
    officer: infoCud,
    licence,
    considerando: printsProperty ? { predial, matricula, direccion, barrio } : null,
  })), [isDesisted, template, currentItem, version, types, initial.reso, legalRecord, people, licence, printsProperty, predial, matricula, direccion, barrio]);
  const { showsTerm, showsCurrentLicence } = resolutive;
  const sections = useMemo(
    () => buildSections(template, draft, fields, { types, showsTerm, showsCurrentLicence }),
    [template, draft, fields, types, showsTerm, showsCurrentLicence],
  );
  // Another type or another list of articles has to be confirmed again.
  const constructionKey = resolutive.constructionArticles.length ? `Construcción|${types.join(',')}|${licence}|${resolutive.constructionArticles.join(',')}|${resolutive.savedTextsKey}` : '';
  const needsConstruction = Boolean(constructionKey) && draft.confirmedSections[RESOLUTIVE_ID] !== fingerprint(constructionKey);
  const pending = useMemo(() => [
    ...listPending(template, sections, fields),
    ...(needsConstruction ? [{ id: `rec-confirm-${RESOLUTIVE_ID}`, label: 'Confirmar los artículos que mencionan construcción', sectionId: RESOLUTIVE_ID }] : []),
  ], [template, sections, fields, needsConstruction]);
  const flagged = sections.filter((section) => section.onlyRecognition?.length);
  const typeNotices = [
    !types.length && 'El numeral 1.1 está vacío. Regístrelo en Actualizar. Mientras tanto, se usa la base general.',
    flagged.length > 0 && `El numeral 1.1 no incluye F. Solo reconocimiento, elimine si no aplica: ${flagged.map((section) => section.title).join('; ')}.`,
  ].filter(Boolean);
  const notices = [...typeNotices, ...resolutive.notices, ...technicalNotices(technical, resolutive.branch)];
  const shownBlocks = sections.filter((section) => section.block).map((section) => section.id);
  const requiredCount = useMemo(() => new Set(sections.flatMap((section) => section.required)).size, [sections]);
  const pendingFields = new Set(pending.filter((entry) => entry.key).map((entry) => entry.key)).size;
  const completed = Math.max(0, requiredCount - pendingFields);

  const previewInput = useMemo(() => ({ template, draft, fields, people, technical, resolutive, pot: initial.pot }), [template, draft, fields, people, technical, resolutive, initial.pot]);
  const deferredInput = useDeferredValue(previewInput);
  const previewHtml = useMemo(
    () => (active ? buildRecognitionDocument({ ...deferredInput, officer: infoCud, interactive: true }) : ''),
    [active, deferredInput],
  );

  const updateDraft = useCallback((change) => {
    setDirty(true);
    setDraft(change);
  }, []);

  const changeField = (key, value) => {
    if (IDENTITY_KEYS.includes(key)) {
      setDirty(true);
      setIdentity((current) => ({ ...current, [key]: value }));
      return;
    }
    updateDraft((current) => ({ ...current, overrides: { ...current.overrides, [key]: value }, confirmed: omit(current.confirmed, key) }));
  };
  const resetField = (key) => updateDraft((current) => ({ ...current, overrides: omit(current.overrides, key) }));

  const newId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const addBlock = (afterId) => {
    const id = `custom-${newId()}`;
    updateDraft((current) => {
      const order = [...current.order];
      order.splice(afterId ? order.indexOf(afterId) + 1 : order.length, 0, id);
      return { ...current, order, custom: { ...current.custom, [id]: { title: 'Considerando libre', text: '' } } };
    });
    setTimeout(() => focusTarget(`rec-custom-${id}`), 0);
  };
  const removeBlock = async (id) => {
    const custom = Boolean(draft.custom[id]);
    if (custom && (draft.custom[id].text.trim() || draft.free[id]?.some((entry) => entry.text.trim()))) {
      const result = await swalConfirm({ title: 'ELIMINAR CONSIDERANDO', text: 'El texto de este considerando libre no se podrá restaurar.', confirmButtonText: 'Eliminar' });
      if (!result.isConfirmed) return;
    }
    updateDraft((current) => ({
      ...current,
      order: current.order.filter((entry) => entry !== id),
      removed: custom ? current.removed : [...current.removed, id],
      custom: custom ? omit(current.custom, id) : current.custom,
      free: custom ? omit(current.free, id) : current.free,
    }));
  };
  const removeText = async (blockId, entry) => {
    if (entry.text.trim()) {
      const result = await swalConfirm({ title: 'ELIMINAR TEXTO', text: 'Este texto propio no se podrá restaurar.', confirmButtonText: 'Eliminar' });
      if (!result.isConfirmed) return;
    }
    updateDraft((current) => removeFreeText(current, blockId, entry.id));
  };
  const actions = {
    addText: (block, kind) => {
      const id = `texto-${newId()}`;
      updateDraft((current) => addFreeText(current, block, id, kind));
      setTimeout(() => focusTarget(`rec-free-${id}`), 0);
    },
    editText: (blockId, id, text) => updateDraft((current) => editFreeText(current, blockId, id, text)),
    // The wording decides which texts are printed, so the move needs the automatic act too.
    moveText: (block, id, step) => updateDraft((current) => moveFreeText({ ...withSourceAct(current, sourceAct), facts: draft.facts }, block, id, step)),
    removeText,
    confirm: (section) => updateDraft((current) => confirmSection(current, section, fields)),
    add: addBlock,
    remove: removeBlock,
    // Swaps with the next considerando on screen; those hidden by the reason are skipped.
    move: (id, step) => updateDraft((current) => {
      const target = shownBlocks[shownBlocks.indexOf(id) + step];
      if (!target) return current;
      const order = [...current.order];
      const [from, to] = [order.indexOf(id), order.indexOf(target)];
      [order[from], order[to]] = [order[to], order[from]];
      return { ...current, order };
    }),
    include: (id, value) => updateDraft((current) => ({ ...current, included: { ...current.included, [id]: value } })),
    togglePart: (id, value) => updateDraft((current) => ({ ...current, parts: { ...current.parts, [id]: value } })),
    editCustom: (id, change) => updateDraft((current) => ({ ...current, custom: { ...current.custom, [id]: { ...current.custom[id], ...change } } })),
  };
  // An action of its own, so its answer is ignored if the expediente changed meanwhile.
  const suggestNumber = () => run('number', async (checkCurrent) => {
    // A refreshed expediente only means this answer is no longer needed.
    const isCurrent = () => {
      try {
        return checkCurrent();
      } catch {
        return false;
      }
    };
    let next;
    try {
      const { data } = await FUN_SERVICE.getLastIdPublicRes();
      const last = String(data?.[0]?.id ?? '').trim();
      // An empty or prefixed answer (another series) cannot be used to calculate the next number.
      if (!/^\d+$/.test(last) || Number(last) < 1) throw new Error('El último consecutivo no es un número.');
      next = String(Number(last) + 1).padStart(4, '0');
    } catch (error) {
      logError('ui_action_failed', error, { module: 'recognition_resolution_number' });
      if (isCurrent()) swalError({ title: 'ERROR AL CARGAR', text: 'No fue posible calcular el consecutivo. Ingréselo manualmente.' });
      return;
    }
    if (isCurrent()) changeField('nRes', next);
  });

  /**
   * Runs one action at a time. `isCurrent` turns false if the expediente, model or format
   * changes, and throws if the expediente data was refreshed in the meantime.
   */
  const run = async (name, task) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(name);
    const startedIn = contextRef.current;
    const isCurrent = () => {
      if (contextRef.current !== startedIn) return false;
      if (sourceRef.current !== currentItem) throw new Error('Los datos del expediente se actualizaron durante el proceso. Inténtelo nuevamente.');
      return true;
    };
    try {
      await task(isCurrent);
    } catch (error) {
      logError('ui_action_failed', error, { module: `recognition_resolution_${name}` });
      if (contextRef.current === startedIn) swalError({ title: swaMsg.generic_eror_title, text: error.response?.data?.message || error.message || swaMsg.generic_error_text, icon: 'warning' });
      else swalClose();
    } finally {
      busyRef.current = false;
      setBusy('');
    }
  };

  /** The backend accepts duplicate numbers, so the person decides before saving one. */
  const confirmNumber = async () => {
    const number = identity.nRes.trim() || initial.identity.nRes;
    const date = identity.fRes || initial.identity.fRes;
    const year = date.slice(0, 4);
    const changed = number !== initial.identity.nRes || year !== initial.identity.fRes.slice(0, 4);
    const checked = `${number}|${year}`;
    if (!number || !date || !changed || checkedNumberRef.current === checked) return true;
    let text = '';
    try {
      if (await isNumberTaken({ expeditionId: currentRecord.id, number, date })) text = `Ya existe otra resolución ${number} de ${year}. Verifique el consecutivo antes de continuar.`;
    } catch (error) {
      logError('ui_action_failed', error, { module: 'recognition_resolution_duplicate' });
      text = 'No fue posible verificar si el consecutivo ya existe.';
    }
    if (text) {
      const result = await swalConfirm({ title: 'VERIFIQUE EL CONSECUTIVO', text, confirmButtonText: 'Continuar de todos modos' });
      if (!result.isConfirmed) return false;
    }
    checkedNumberRef.current = checked;
    return true;
  };

  const save = async ({ issue = false } = {}) => {
    const stored = await saveResolution({ item: currentItem, expeditionId: currentRecord.id, baseline, systemBaseline: initial.systemSnapshot, template, draft, identity, pot: initial.pot, issue, legacy: legacyValues(template, fields) });
    const saved = readRecord({ ...currentRecord, ...stored }, template.model);
    setIdentity(saved.identity);
    setBaseline(saved.snapshot);
    setDirty(false);
    onSaved(stored);
  };

  const showPending = async (entries) => {
    await swalInfo({
      title: 'FALTAN DATOS',
      text: `${entries.slice(0, 8).map((entry) => entry.label).join('; ')}${entries.length > 8 ? `; y ${entries.length - 8} más` : ''}.`,
      icon: 'warning',
      didClose: () => focusTarget(entries[0].id),
    });
  };

  const loadTables = () => fetchTechnicalTables({ template, draft, item: currentItem, version, identity, officer: infoCud, pot: initial.pot });

  const showBlocking = () => swalInfo({
    title: 'FALTAN DATOS EN EL SISTEMA',
    text: resolutive.blocking.join(' '),
    icon: 'warning',
    didClose: () => focusTarget('rec-system'),
  });

  const SIGNATURE_MISSING = 'Seleccione en Firma si se imprime Proyectado, Revisado o ambos.';
  const showSignatureMissing = () => swalInfo({
    title: 'FALTA ELEGIR LA FIRMA',
    text: SIGNATURE_MISSING,
    icon: 'warning',
    didClose: () => focusTarget('rec-signature'),
  });

  /** Tells the person what will be printed differently. It never blocks the document. */
  const confirmNotices = async (tables) => {
    const entries = [...typeNotices, ...resolutive.notices, ...technicalNotices(tables, resolutive.branch)];
    if (!entries.length) return true;
    const result = await swalConfirm({
      title: 'REVISE ANTES DE DESCARGAR',
      text: entries.join(' '),
      confirmButtonText: 'Continuar',
    });
    return result.isConfirmed;
  };

  /** The same document and PDF options are used by DESCARGAR PDF and EDITAR PDF. */
  const buildFinal = (tables) => {
    const html = buildRecognitionDocument({ template, draft, fields, people, technical: tables, resolutive, officer: infoCud, pot: initial.pot });
    return { html, margins: recognitionMargins(measureHeader(html), draft.pageSize), filename: `Resolucion ${currentItem.id_public}.pdf` };
  };

  const handleSave = () => run('save', async (isCurrent) => {
    if (!await confirmNumber() || !isCurrent()) return;
    await save();
    swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text });
    onDocumentReady();
  });

  const handleLoadTables = () => run('tables', async (isCurrent) => {
    const tables = await loadTables();
    if (isCurrent()) setTechnical(tables);
  });

  const handleDownload = () => run('download', async (isCurrent) => {
    if (pending.length) {
      await showPending(pending);
      return;
    }
    if (resolutive.blocking.length) {
      await showBlocking();
      return;
    }
    // Issuing needs an explicit choice of signature lines. Saving does not.
    if (!draft.signature) {
      await showSignatureMissing();
      return;
    }
    if (preparedDocument) {
      const result = await swalConfirm({
        title: 'DOCUMENTO ABIERTO EN EL EDITOR',
        text: 'DESCARGAR PDF usa los datos del formulario y no incluye los cambios hechos en el editor. Para incluirlos, use «Descargar PDF» dentro del editor.',
        confirmButtonText: 'Descargar desde el formulario',
      });
      if (!result.isConfirmed || !isCurrent()) return;
    }
    if (!await confirmNumber() || !isCurrent()) return;
    swalProgressPDF({ title: 'Generando PDF' });
    swalUpdateProgress(10, 'Calculando tablas técnicas...');
    const tables = await loadTables();
    if (!isCurrent()) { swalClose(); return; }
    setTechnical(tables);
    swalClose();
    if (!await confirmNotices(tables) || !isCurrent()) return;
    if (initial.issuedBefore) {
      const result = await swalConfirm({
        title: 'VOLVER A EMITIR LA RESOLUCIÓN',
        text: 'Esta resolución ya se emitió con el formato anterior. Si continúa, se guardará y se emitirá de nuevo con el formato general.',
        confirmButtonText: 'Continuar',
        cancelButtonText: 'Cancelar',
      });
      if (!result.isConfirmed || !isCurrent()) return;
    }
    swalProgressPDF({ title: 'Generando PDF' });
    // Only a complete document is stored as granted.
    swalUpdateProgress(30, 'Guardando datos...');
    await save({ issue: true });
    try {
      if (!isCurrent()) throw new Error('El expediente, el modelo o el formato cambió durante el proceso.');
      swalUpdateProgress(50, 'Generando PDF en el servidor...');
      await downloadRecognitionPdf({
        ...buildFinal(tables),
        onDownloadProgress: () => swalUpdateProgress(90, 'Descargando archivo...'),
      });
    } catch (error) {
      // The resolution is already stored, so the person must know it even from another screen.
      logError('ui_action_failed', error, { module: 'recognition_resolution_pdf_after_save' });
      swalError({
        title: 'SE GUARDÓ, PERO NO SE GENERÓ EL PDF',
        text: `La resolución ${identity.nRes} del expediente ${currentItem.id_public} quedó guardada como ${template.header.state}, pero no se generó el PDF. Abra el expediente y use DESCARGAR PDF de nuevo. ${error.response?.data?.message || error.message || ''}`.trim(),
        icon: 'warning',
      });
      return;
    }
    swalClose();
    onDocumentReady();
  });

  const handleEdit = () => run('edit', async (isCurrent) => {
    if (preparedDocument) {
      const result = await swalConfirm({
        title: 'REEMPLAZAR DOCUMENTO',
        text: 'Ya hay un documento abierto en el editor. Si continúa, se perderán los cambios que haya hecho en él.',
        confirmButtonText: 'Reemplazar',
      });
      if (!result.isConfirmed || !isCurrent()) return;
    }
    const tables = await loadTables();
    if (!isCurrent()) return;
    setTechnical(tables);
    const missing = [...pending.map((entry) => entry.label), ...resolutive.blocking, ...(draft.signature ? [] : [SIGNATURE_MISSING])];
    if (missing.length) {
      const result = await swalConfirm({
        title: 'FALTAN DATOS',
        text: `${missing.slice(0, 8).join('; ')}${missing.length > 8 ? `; y ${missing.length - 8} más` : ''}. Puede completarlos en el editor. Los que tienen una marca aparecen resaltados.`,
        confirmButtonText: 'Abrir editor',
      });
      if (!result.isConfirmed || !isCurrent()) return;
    }
    setPreparedDocument({ ...buildFinal(tables), documentType: RECOGNITION_MODEL });
  });

  const isBusy = Boolean(busy);
  const percent = requiredCount ? Math.round((completed * 100) / requiredCount) : 100;
  const requiredKeys = new Set(sections.flatMap((section) => section.required));
  const renderSection = (section) => (
    <RecognitionSection
      key={section.id}
      section={section}
      template={template}
      draft={draft}
      missingCount={pending.filter((entry) => entry.sectionId === section.id && !entry.id.startsWith('rec-confirm-')).length}
      position={shownBlocks.indexOf(section.id)}
      total={shownBlocks.length}
      disabled={isBusy}
      actions={actions}
      renderField={(key) => (
        <RecognitionField
          key={key}
          template={template}
          fieldKey={key}
          fields={fields}
          required={requiredKeys.has(key)}
          disabled={isBusy}
          onChange={changeField}
          onReset={resetField}
          action={key === 'nRes' ? <Button type="button" className="rp-button" disabled={isBusy} onClick={suggestNumber}>GENERAR</Button> : null}
        />
      )}
    >
      {section.id === 'header' && (
        <div className="rp-grid-fields">
          {!isDesisted && <p className="rp-note rp-wide" role="status">
            {!typedAct(draft) && 'Redacción: la del modelo, con licencia. Se define cuando «Tipo y modalidad» tenga texto.'}
            {typedAct(draft) && licence && 'Redacción con licencia: el texto menciona «licencia».'}
            {typedAct(draft) && !licence && 'Redacción sin licencia: el texto no menciona «licencia».'}
          </p>}
          <div>
            <label htmlFor="rec-authenticity" className="rp-label">Autenticidad</label>
            <select id="rec-authenticity" className="rp-control" value={draft.authenticity} disabled={isBusy} onChange={(event) => updateDraft((current) => ({ ...current, authenticity: event.target.value }))}>
              {AUTHENTICITY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rec-signature" className="rp-label">Firma</label>
            <select id="rec-signature" className="rp-control" value={draft.signature} disabled={isBusy} aria-invalid={!draft.signature} onChange={(event) => updateDraft((current) => ({ ...current, signature: event.target.value }))}>
              <option value="">— Seleccione —</option>
              {SIGNATURE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rec-page-size" className="rp-label">Tamaño de hoja</label>
            <select id="rec-page-size" className="rp-control" value={draft.pageSize} disabled={isBusy} onChange={(event) => updateDraft((current) => ({ ...current, pageSize: event.target.value }))}>
              {PAGE_SIZE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </div>
        </div>
      )}
    </RecognitionSection>
  );

  return (
    <div className="rp" data-testid="recognition-panel">
      <div className="rp-top">
        <h3>Resolución</h3>
        {dirty && <span className="rp-tag rp-tag-missing">Hay cambios sin guardar</span>}
        <span className="rp-space" />
        <div className="rp-progress">
          <span>{completed} de {requiredCount} datos ({percent}%)</span>
          <progress value={completed} max={Math.max(requiredCount, 1)} aria-label="Datos completos" />
        </div>
        <Button type="button" variant="outline" className="rp-button" disabled={isBusy} onClick={handleEdit}><Icon name="edit" size={13} /> {busy === 'edit' ? 'PREPARANDO...' : 'EDITAR PDF'}</Button>
        <Button type="button" variant="outline" className="rp-button" disabled={isBusy} onClick={handleSave}><Icon name="share-square" size={13} /> {busy === 'save' ? 'GUARDANDO...' : 'GUARDAR'}</Button>
        <Button type="button" className="rp-button" disabled={isBusy} onClick={handleDownload}><Icon name="file-pdf" size={13} /> DESCARGAR PDF</Button>
      </div>

      {initial.issuedBefore && (
        <p className="rp-blocking" role="status">
          Esta resolución ya se emitió con el formato anterior (N.º {initial.identity.nRes || 'sin número'} del {formatLongDate(initial.identity.fRes) || 'sin fecha'}). Para volver a descargarla sin cambios, use USAR FORMATO ANTERIOR.
        </p>
      )}

      <section id="rec-system" className="rp-system" tabIndex={-1} aria-label="Parte resolutiva">
        <div className="rp-system-head">
          <strong>Parte resolutiva</strong>
          <span>Se toma del sistema.{showsTerm ? ' Aquí solo se define la vigencia.' : ''}{showsCurrentLicence ? ' Modificación de licencia vigente: el artículo 8 usa la licencia vigente y su fecha de «Datos de la resolución».' : ''} 1.1: {types.join(', ') || 'vacío'}.</span>
          <span className="rp-space" />
          {!isDesisted && <Button type="button" variant="outline" className="rp-button" disabled={isBusy} onClick={handleLoadTables}>{busy === 'tables' ? 'CARGANDO...' : 'VER TABLAS TÉCNICAS'}</Button>}
        </div>
        {resolutive.blocking.length > 0 && (
          <div className="rp-blocking">
            <strong>Impiden descargar el PDF:</strong>
            <ul>{resolutive.blocking.map((text) => <li key={text}>{text}</li>)}</ul>
          </div>
        )}
        {constructionKey && (
          <div className="rp-confirm">
            <span>
              El numeral 1.1 no incluye D ni F, pero estos artículos mencionan construcción o licencia: {resolutive.constructionArticles.join(', ')}. Revíselos en la vista previa.
              {' '}Si un texto no aplica, cámbielo en EDITAR PDF.{needsConstruction ? '' : ' Confirmado.'}
            </span>
            {needsConstruction && (
              <Button id={`rec-confirm-${RESOLUTIVE_ID}`} type="button" className="rp-button" disabled={isBusy} aria-label="Confirmar los artículos que mencionan construcción" onClick={() => updateDraft((current) => ({ ...current, confirmedSections: { ...current.confirmedSections, [RESOLUTIVE_ID]: fingerprint(constructionKey) } }))}>CONFIRMAR</Button>
            )}
          </div>
        )}
        {notices.length > 0 && (
          <details open={typeNotices.length > 0 || undefined}>
            <summary>Avisos que no impiden descargar ({notices.length})</summary>
            <ul>{notices.map((text) => <li key={text}>{text}</li>)}</ul>
          </details>
        )}
      </section>

      <div className="rp-main">
        <div className="rp-editor">
          <div className="rp-editor-title">
            <h4>PARTE CONSIDERATIVA: ingrese solo los datos particulares</h4>
            <span>Los textos generales ya vienen del modelo</span>
          </div>
          {sections.map(renderSection)}
          <div className="rp-card rp-card-soft">
            <Button type="button" className="rp-button" disabled={isBusy} onClick={() => addBlock()}>+ AGREGAR CONSIDERANDO</Button>{' '}
            {draft.removed.length > 0 && (
              <Button type="button" variant="outline" className="rp-button" disabled={isBusy} aria-expanded={showRemoved} onClick={() => setShowRemoved((current) => !current)}>RESTAURAR ELIMINADOS ({draft.removed.length})</Button>
            )}
            {showRemoved && draft.removed.map((id) => (
              <div key={id} className="rp-restore">
                <span>{getBlock(template, draft, id).title}</span>
                <Button type="button" variant="outline" className="rp-button" disabled={isBusy} aria-label={`Restaurar: ${getBlock(template, draft, id).title}`} onClick={() => updateDraft((current) => restoreBlock(template, current, id))}>Restaurar</Button>
              </div>
            ))}
            <p className="rp-note">Los considerandos libres se escriben a mano; la numeración se ajusta sola al agregar, mover o eliminar.</p>
          </div>
        </div>

        <div ref={previewRef} className="rp-preview" tabIndex={0} role="region" aria-label="Vista previa de la resolución">
          {/* buildRecognitionDocument escapes every value; templates cannot contain HTML. */}
          <div
            className="rp-page"
            style={{ zoom: scale }}
            onClick={(event) => {
              const { field } = event.target.closest?.('[data-field]')?.dataset || {};
              if (field) focusTarget(`rec-field-${field}`);
            }}
            dangerouslySetInnerHTML={{ __html: previewHtml }}
          />
        </div>
      </div>

      {preparedDocument && (
        <>
          <p role="note" className="rp-blocking">
            Los cambios hechos en el editor no se guardan en Dovela. Descargue el PDF desde el editor antes de salir.
          </p>
          <EXP_RES_2 preparedDocument={preparedDocument} swaMsg={swaMsg} currentItem={currentItem} currentModel={RECOGNITION_MODEL} />
        </>
      )}
    </div>
  );
}
