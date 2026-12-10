import { useEffect, useMemo, useRef, useState } from 'react';
import FUNService from '../../api/fun.service'
import { Button } from '@/shared/ui/button';
import DataTable from '@/shared/components/data-table-bridge';
import { Icon } from '@/shared/components/icon';
import { swalConfirm, swalError, swalLoading, swalSuccess } from '@/shared/utils/swalAdapter';
import FunUpdateSectionLegend from './components/FunUpdateSectionLegend.jsx';
import TechnicalBoundaryRows from './components/TechnicalBoundaryRows.jsx';
import TraditionalBoundaryHistory from './components/TraditionalBoundaryHistory.jsx';
import useLazyChangeLog from './components/useLazyChangeLog.js';

const TRADITIONAL_BOUNDARY = { value: 'TRADICIONAL', title: 'Linderos Tradicionales' };
const DIRECTIONS = ['NORTE', 'SUR', 'ORIENTE', 'OCCIDENTE'];
const POINT_LABEL_PATTERN = /^[A-Za-z0-9]+$/;
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;
const MAX_NEW_TECHNICAL_ROWS = 100;
// Messages per field; the keys match the `invalidFields` the batch endpoint answers per row.
const TECHNICAL_FIELD_MESSAGES = {
  lindero: 'Ingrese el lindero.',
  colindante: 'Ingrese el predio colindante.',
  puntoInicialEtiqueta: 'La etiqueta del punto inicial solo admite letras y números.',
  puntoInicialX: 'Ingrese una coordenada inicial X válida.',
  puntoInicialY: 'Ingrese una coordenada inicial Y válida.',
  puntoFinalEtiqueta: 'La etiqueta del punto final solo admite letras y números.',
  puntoFinalX: 'Ingrese una coordenada final X válida.',
  puntoFinalY: 'Ingrese una coordenada final Y válida.',
  distancia: 'Ingrese una distancia mayor que cero.',
  id: 'Este lindero ya no puede actualizarse en esta solicitud.',
};
const TECHNICAL_NUMERIC_FIELDS = ['puntoInicialX', 'puntoInicialY', 'puntoFinalX', 'puntoFinalY'];

// Older technical rows only have coord/longitud/colinda; they load into lindero/distancia/colindante.
const createTechnicalRow = (rowKey, item = {}) => ({
  id: item.id || null,
  rowKey,
  lindero: String(item.lindero || item.coord || ''),
  puntoInicialEtiqueta: String(item.puntoInicialEtiqueta || ''),
  puntoInicialX: String(item.puntoInicialX ?? ''),
  puntoInicialY: String(item.puntoInicialY ?? ''),
  puntoFinalEtiqueta: String(item.puntoFinalEtiqueta || ''),
  puntoFinalX: String(item.puntoFinalX ?? ''),
  puntoFinalY: String(item.puntoFinalY ?? ''),
  distancia: String(item.distancia || item.longitud || ''),
  colindante: String(item.colindante || item.colinda || ''),
  isDirty: false,
});

const toTechnicalRows = (items) => (Array.isArray(items) ? items : [])
  .map(item => createTechnicalRow(`tecnico-${item.id}`, item));

const hasPendingTechnicalRow = (rows) => rows.some(row => row.isDirty || !row.id);

function validateTechnicalRow(row) {
  const errors = {};
  if (!row.lindero.trim()) errors.lindero = TECHNICAL_FIELD_MESSAGES.lindero;
  if (!row.colindante.trim()) errors.colindante = TECHNICAL_FIELD_MESSAGES.colindante;
  if (!POINT_LABEL_PATTERN.test(row.puntoInicialEtiqueta.trim())) errors.puntoInicialEtiqueta = TECHNICAL_FIELD_MESSAGES.puntoInicialEtiqueta;
  if (!POINT_LABEL_PATTERN.test(row.puntoFinalEtiqueta.trim())) errors.puntoFinalEtiqueta = TECHNICAL_FIELD_MESSAGES.puntoFinalEtiqueta;
  TECHNICAL_NUMERIC_FIELDS.forEach(field => {
    if (!DECIMAL_PATTERN.test(row[field].trim())) errors[field] = TECHNICAL_FIELD_MESSAGES[field];
  });
  if (!DECIMAL_PATTERN.test(row.distancia.trim()) || Number(row.distancia.trim().replace(',', '.')) <= 0) errors.distancia = TECHNICAL_FIELD_MESSAGES.distancia;
  return errors;
}

// Maps the batch endpoint's `invalidRows` ([{ clientId, invalidFields }]) to per-row field messages.
function toServerRowErrors(invalidRows) {
  if (!Array.isArray(invalidRows)) return {};
  return invalidRows.reduce((rowErrors, row) => {
    const fields = (Array.isArray(row.invalidFields) ? row.invalidFields : []).reduce((fieldErrors, field) => (TECHNICAL_FIELD_MESSAGES[field]
      ? { ...fieldErrors, [field]: TECHNICAL_FIELD_MESSAGES[field] }
      : fieldErrors), {});
    return Object.keys(fields).length ? { ...rowErrors, [row.clientId]: fields } : rowErrors;
  }, {});
}

// The traditional inputs are uncontrolled and are no longer remounted on every render, so a successful create clears
// them explicitly (the direction goes back to its default).
function clearBoundaryInputs(ids) {
  ids.forEach(id => {
    const input = document.getElementById(id);
    if (input) input.value = input.tagName === 'SELECT' ? 'NORTE' : '';
  });
}

const FUNN4 = ({ swaMsg, currentItem, currentVersion, requestUpdate }) => {
  const boundaryHistory = useLazyChangeLog(
    currentItem.id || null,
    () => FUNService.getTraditionalBoundaryChangeLog(currentItem.id).then(response => response.data),
    { errorMessage: 'No fue posible cargar el historial de linderos.' },
  );
  // One create at a time: a second click while saving would create a duplicate boundary.
  const createInFlightRef = useRef(false);
  const [isCreating, setIsCreating] = useState(false);

  // Technical boundaries are edited as a table and saved together through the batch endpoint.
  const [technicalRows, setTechnicalRows] = useState(() => toTechnicalRows(currentItem.fun_4_technicals));
  const [technicalErrors, setTechnicalErrors] = useState({});
  const [deletedTechnicalIds, setDeletedTechnicalIds] = useState([]);
  const [newBoundaryCount, setNewBoundaryCount] = useState('');
  const [quantityError, setQuantityError] = useState('');
  const [isAddingRows, setIsAddingRows] = useState(false);
  const [isSavingTechnicalRows, setIsSavingTechnicalRows] = useState(false);
  // One batch save at a time: a second click while saving would send the new rows twice.
  const technicalSaveInFlightRef = useRef(false);
  const nextTechnicalRow = useRef(1);
  const hasPendingTechnicalChanges = hasPendingTechnicalRow(technicalRows) || deletedTechnicalIds.length > 0;
  const hasPendingTechnicalChangesRef = useRef(hasPendingTechnicalChanges);
  hasPendingTechnicalChangesRef.current = hasPendingTechnicalChanges;

  // Another FUN discards whatever was being edited for the previous one.
  useEffect(() => {
    setTechnicalRows(toTechnicalRows(currentItem.fun_4_technicals));
    setTechnicalErrors({});
    setDeletedTechnicalIds([]);
    setNewBoundaryCount('');
    setQuantityError('');
    setIsAddingRows(false);
  }, [currentItem.id]);

  // A refreshed FUN (requestUpdate) reloads the rows, unless the user has unsaved technical changes.
  useEffect(() => {
    if (hasPendingTechnicalChangesRef.current) return;
    setTechnicalRows(toTechnicalRows(currentItem.fun_4_technicals));
  }, [currentItem.fun_4_technicals]);

  useEffect(() => {
    const [rowKey, rowErrors] = Object.entries(technicalErrors)[0] || [];
    const field = rowErrors && Object.keys(rowErrors)[0];
    if (field) document.getElementById(`f_4t_${rowKey}_${field}`)?.focus();
  }, [technicalErrors]);

  const submitCreate = (request, inputIds, afterSuccess) => {
    if (createInFlightRef.current) return;
    createInFlightRef.current = true;
    setIsCreating(true);
    swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
    Promise.resolve()
      .then(request)
      .then(response => {
        if (response.data === 'OK') {
          swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
          clearBoundaryInputs(inputIds);
          afterSuccess?.();
          requestUpdate(currentItem.id);
        } else {
          swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
        }
      })
      .catch(() => {
        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
      })
      .finally(() => {
        createInFlightRef.current = false;
        setIsCreating(false);
      });
  };

  const requestResponsibleName = useMemo(() => {
    const responsible = Array.isArray(currentItem.fun_53s)
      ? currentItem.fun_53s.find(item => Number(item.version) === Number(currentVersion))
      : null;
    return [responsible?.name, responsible?.surname].filter(Boolean).join(' ').trim();
  }, [currentItem.fun_53s, currentVersion]);

  const boundaries = (Array.isArray(currentItem.fun_4s) ? currentItem.fun_4s : [])
    .map(item => ({ ...item, rowKey: `tradicional-${item.id}` }));

  const createBoundary = () => {
    const suffix = TRADITIONAL_BOUNDARY.value.toLowerCase();
    const coord = document.getElementById(`f_41_${suffix}`)?.value || '';
    const longitud = document.getElementById(`f_42_${suffix}`)?.value.trim() || '';
    const colinda = document.getElementById(`f_43_${suffix}`)?.value.trim() || '';
    const numericLength = Number(longitud.replace(',', '.'));

    if (!DIRECTIONS.includes(coord) || !Number.isFinite(numericLength) || numericLength <= 0 || !colinda) {
      swalError({ title: 'Campos incompletos', text: 'Indique un lindero, una longitud positiva y el predio colindante.' });
      return;
    }

    const formData = new FormData();
    formData.set('fun0Id', currentItem.id);
    formData.set('coord', coord);
    formData.set('longitud', longitud);
    formData.set('colinda', colinda);

    submitCreate(
      () => FUNService.create_fun4(formData),
      [`f_41_${suffix}`, `f_42_${suffix}`, `f_43_${suffix}`],
      boundaryHistory.refresh,
    );
  };

  const deleteBoundary = (id) => {
    swalConfirm({
      title: 'ELIMINAR ESTE ITEM',
      text: '¿Esta seguro de eliminar de forma permanente este item?',
      icon: 'question',
      confirmButtonText: 'ELIMINAR',
    }).then(result => {
      if (!result.isConfirmed) return;
      swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
      FUNService.delete_4(id).then(response => {
        if (response.data === 'OK') {
          swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
          boundaryHistory.refresh();
          requestUpdate(currentItem.id);
        } else {
          swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
        }
      }).catch(() => {
        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
      });
    });
  };

  const clearTechnicalError = (rowKey, field) => {
    setTechnicalErrors(errors => {
      if (!errors[rowKey]?.[field]) return errors;
      const { [field]: _removedField, ...remainingFields } = errors[rowKey];
      if (Object.keys(remainingFields).length) return { ...errors, [rowKey]: remainingFields };
      const { [rowKey]: _removedRow, ...remainingRows } = errors;
      return remainingRows;
    });
  };

  const closeQuantityForm = () => {
    setIsAddingRows(false);
    setNewBoundaryCount('');
    setQuantityError('');
  };

  const addTechnicalRows = () => {
    const count = Number(newBoundaryCount.trim());
    if (!/^\d+$/.test(newBoundaryCount.trim()) || !Number.isInteger(count) || count < 1 || count > MAX_NEW_TECHNICAL_ROWS) {
      setQuantityError('Ingrese una cantidad entera entre 1 y 100.');
      return;
    }

    setTechnicalRows(rows => [
      ...rows,
      ...Array.from({ length: count }, () => createTechnicalRow(`nuevo-${nextTechnicalRow.current++}`)),
    ]);
    closeQuantityForm();
  };

  const updateTechnicalRow = (rowKey, field, value) => {
    setTechnicalRows(rows => rows.map(row => (row.rowKey === rowKey ? { ...row, [field]: value, isDirty: true } : row)));
    clearTechnicalError(rowKey, field);
  };

  // A new row is dropped right away; an existing one is confirmed and only deleted when the table is saved.
  const removeTechnicalRow = (row) => {
    const remove = () => {
      setTechnicalRows(rows => rows.filter(item => item.rowKey !== row.rowKey));
      setTechnicalErrors(errors => {
        const { [row.rowKey]: _removedRow, ...remainingErrors } = errors;
        return remainingErrors;
      });
      if (row.id) setDeletedTechnicalIds(ids => [...ids, row.id]);
    };

    if (!row.id) {
      remove();
      return;
    }
    swalConfirm({
      title: 'ELIMINAR ESTE LINDERO',
      text: 'El cambio se aplicará cuando guarde los linderos técnicos.',
      icon: 'question',
      confirmButtonText: 'ELIMINAR',
    }).then(result => {
      if (result.isConfirmed) remove();
    });
  };

  const saveTechnicalRows = () => {
    if (technicalSaveInFlightRef.current) return;
    const changedRows = technicalRows.filter(row => row.isDirty || !row.id);
    const rowErrors = changedRows.reduce((errors, row) => {
      const fields = validateTechnicalRow(row);
      return Object.keys(fields).length ? { ...errors, [row.rowKey]: fields } : errors;
    }, {});
    if (Object.keys(rowErrors).length) {
      setTechnicalErrors(rowErrors);
      return;
    }
    if (!changedRows.length && !deletedTechnicalIds.length) return;

    // Only new and edited rows travel; clientId lets the backend point its errors at a row.
    const boundariesPayload = changedRows.map(({ id, rowKey, isDirty: _isDirty, ...values }) => ({
      clientId: rowKey,
      ...(id ? { id } : {}),
      ...values,
    }));
    technicalSaveInFlightRef.current = true;
    setIsSavingTechnicalRows(true);
    setTechnicalErrors({});
    swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
    FUNService.update_fun4TechnicalBatch({ fun0Id: currentItem.id, boundaries: boundariesPayload, deletedIds: deletedTechnicalIds })
      .then(response => {
        const savedRows = response.data?.boundaries;
        if (!Array.isArray(savedRows)) throw new Error('La respuesta de linderos técnicos no es válida.');
        hasPendingTechnicalChangesRef.current = false;
        setTechnicalRows(toTechnicalRows(savedRows));
        setDeletedTechnicalIds([]);
        swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
        requestUpdate(currentItem.id);
      })
      .catch(error => {
        const serverRowErrors = toServerRowErrors(error?.response?.data?.invalidRows);
        if (Object.keys(serverRowErrors).length) {
          swalError({ title: 'Campos inválidos', text: 'Corrija los campos resaltados antes de guardar.' });
          setTechnicalErrors(serverRowErrors);
          return;
        }
        swalError({ title: swaMsg.generic_eror_title, text: error?.response?.data?.message || swaMsg.generic_error_text });
      })
      .finally(() => {
        technicalSaveInFlightRef.current = false;
        setIsSavingTechnicalRows(false);
      });
  };

  const columns = [
    { name: 'LINDEROS', selector: row => row.coord, sortable: true, filterable: true, cell: row => <span className="text-sm">{row.coord}</span> },
    { name: 'LONGITUD', selector: row => row.longitud, sortable: true, filterable: true, cell: row => <span className="text-sm">{row.longitud}</span> },
    { name: 'COLINDA CON', selector: row => row.colinda, cell: row => <span className="text-sm">{row.colinda}</span> },
    { name: 'ACCIÓN', button: true, cell: row => <Button variant="destructive" size="sm" onClick={() => deleteBoundary(row.id)}><Icon name="trash-alt" size={16} /></Button> },
  ];

  const suffix = TRADITIONAL_BOUNDARY.value.toLowerCase();
  const headerCellClassName = 'border-b border-r border-slate-400 px-2 py-1 text-center text-[9px] font-semibold uppercase dark:border-slate-600';

  return <fieldset className="p-3">
    <FunUpdateSectionLegend id="funn_4" step="4">Linderos, Dimensiones y Áreas</FunUpdateSectionLegend>
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {/* The inputs are uncontrolled and rendered inline (not as a nested component) so that a state change of the
          form, such as the boundary history loading or toggling, does not remount them and wipe what was typed. */}
      <section className="rounded-md border border-border bg-card p-3 shadow-sm" aria-label={TRADITIONAL_BOUNDARY.title}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="mb-0 text-sm font-semibold">{TRADITIONAL_BOUNDARY.title}</h3>
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label htmlFor={`f_41_${suffix}`}>4.1 Linderos</label>
            <div className="input-group mt-1">
              <span className="input-group-text bg-primary text-primary-foreground"><Icon name="compass" size={16} /></span>
              <select className="form-select" id={`f_41_${suffix}`} defaultValue="NORTE">
                {DIRECTIONS.map(direction => <option key={direction}>{direction}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor={`f_42_${suffix}`}>4.2 Longitud (en m)</label>
            <div className="input-group mt-1">
              <span className="input-group-text bg-primary text-primary-foreground"><Icon name="ruler" size={16} /></span>
              <input type="text" inputMode="decimal" className="form-control" id={`f_42_${suffix}`} />
            </div>
          </div>
          <div>
            <label htmlFor={`f_43_${suffix}`}>4.3 Colinda con</label>
            <div className="input-group mt-1">
              <span className="input-group-text bg-primary text-primary-foreground"><Icon name="home" size={16} /></span>
              <input type="text" className="form-control" id={`f_43_${suffix}`} />
            </div>
          </div>
        </div>
        <div className="mt-3 text-right">
          <Button size="sm" disabled={isCreating} onClick={createBoundary}><Icon name="file-alt" size={16} /> AÑADIR ITEM</Button>
        </div>
      </section>
    </div>
    <div className="mt-4">
      <DataTable
        keyField="rowKey"
        paginationComponentOptions={{ rowsPerPageText: 'Publicaciones por Pagina:', rangeSeparatorText: 'de' }}
        noDataComponent="No hay Items"
        striped="true"
        columns={columns}
        data={boundaries}
        highlightOnHover
        pagination
        paginationPerPage={5}
        paginationRowsPerPageOptions={[5, 10, 15]}
        className="data-table-component"
        noHeader
      />
    </div>
    <TraditionalBoundaryHistory
      entries={boundaryHistory.entries}
      error={boundaryHistory.error}
      loading={boundaryHistory.loading}
      unavailable={boundaryHistory.unavailable}
      hasLoaded={boundaryHistory.hasLoaded}
      requestResponsibleName={requestResponsibleName}
      expanded={boundaryHistory.isOpen}
      onToggle={boundaryHistory.toggle}
    />
    <section className="mt-4 rounded-md border border-border bg-card p-3 shadow-sm" aria-label="Linderos Técnicos">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="mb-0 text-sm font-semibold">Linderos Técnicos</h3>
            <span className="rounded bg-muted px-2 py-1 text-[10px] font-semibold text-muted-foreground">CONTROL INTERNO</span>
          </div>
          <p className="mb-0 text-sm text-muted-foreground">Agregue las filas necesarias y guarde todos los cambios juntos.</p>
        </div>
        {!isAddingRows ? <Button type="button" size="sm" disabled={isSavingTechnicalRows} onClick={() => setIsAddingRows(true)}><Icon name="file-alt" size={16} /> AÑADIR</Button> : null}
      </div>
      {isAddingRows ? <div className="mb-3 rounded-md border border-border bg-muted/30 p-3">
        <label htmlFor="f_4t_quantity">Cantidad de linderos nuevos</label>
        <div className="mt-1 flex flex-wrap items-start gap-2">
          <div>
            <input type="text" inputMode="numeric" id="f_4t_quantity" value={newBoundaryCount} className={`form-control${quantityError ? ' is-invalid' : ''}`} aria-invalid={Boolean(quantityError)} aria-describedby={quantityError ? 'f_4t_quantity-error' : undefined} onChange={event => { setNewBoundaryCount(event.target.value); setQuantityError(''); }} />
            {quantityError ? <div id="f_4t_quantity-error" className="invalid-feedback" role="alert">{quantityError}</div> : null}
          </div>
          <Button type="button" size="sm" onClick={addTechnicalRows}>CREAR FILAS</Button>
          <Button type="button" size="sm" variant="outline" onClick={closeQuantityForm}>CANCELAR</Button>
        </div>
      </div> : null}
      {Object.keys(technicalErrors).length ? <p className="mb-3 text-sm text-destructive" role="alert">Corrija los campos resaltados antes de guardar.</p> : null}
      {technicalRows.length ? <div className="overflow-auto rounded-md border border-border">
        <table className="min-w-[960px] w-full table-fixed border-separate border-spacing-0 text-[11px] text-foreground" aria-label="Tabla de linderos técnicos">
          <colgroup>
            <col className="w-10" />
            <col className="w-32" />
            <col className="w-24" />
            <col className="w-10" />
            <col className="w-28" />
            <col className="w-24" />
            <col className="w-10" />
            <col className="w-28" />
            <col className="w-24" />
            <col className="w-32" />
            <col className="w-14" />
          </colgroup>
          <thead className="bg-slate-200 text-foreground/80 dark:bg-slate-800 dark:text-slate-300">
            <tr>
              <th rowSpan={2} scope="col" className={headerCellClassName}>#</th>
              <th rowSpan={2} scope="col" className={headerCellClassName}>Lindero</th>
              <th colSpan={3} scope="colgroup" className={headerCellClassName}>Punto inicial</th>
              <th colSpan={3} scope="colgroup" className={headerCellClassName}>Punto final</th>
              <th rowSpan={2} scope="col" className={headerCellClassName}>Distancia (m)</th>
              <th rowSpan={2} scope="col" className={headerCellClassName}>Colindante</th>
              <th rowSpan={2} scope="col" className={`${headerCellClassName} last:border-r-0`}>Acción</th>
            </tr>
            <tr>
              <th scope="col" className={headerCellClassName}>Punto</th>
              <th colSpan={2} scope="colgroup" className={headerCellClassName}>Coordenada</th>
              <th scope="col" className={headerCellClassName}>Punto</th>
              <th colSpan={2} scope="colgroup" className={headerCellClassName}>Coordenada</th>
            </tr>
          </thead>
          <tbody>
            {technicalRows.map((row, index) => <TechnicalBoundaryRows key={row.rowKey} row={row} rowNumber={index + 1} striped={index % 2 === 1} showSeparator={index > 0} errors={technicalErrors[row.rowKey]} isSaving={isSavingTechnicalRows} onChange={updateTechnicalRow} onRemove={removeTechnicalRow} />)}
          </tbody>
        </table>
      </div> : <p className="mb-0 text-sm text-muted-foreground">No hay linderos técnicos. Use AÑADIR para crear filas.</p>}
      <div className="mt-3 text-right">
        <Button type="button" size="sm" disabled={isSavingTechnicalRows || !hasPendingTechnicalChanges} onClick={saveTechnicalRows}>
          <Icon name="file-alt" size={16} /> {isSavingTechnicalRows ? 'GUARDANDO...' : 'GUARDAR LINDEROS TÉCNICOS'}
        </Button>
      </div>
    </section>
  </fieldset>;
};

export default FUNN4;
