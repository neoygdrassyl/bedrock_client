import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import dayjs from 'dayjs';

import { useClocksManager, useScheduleConfig } from './hooks/useClocksManager';
import { generateClocks } from './config/clocks.definitions';
import { ClockRow, ClockTableHeader, DEFAULT_CLOCK_COLUMN_VISIBILITY, getClockTableWidth } from './components/ClockRow';
import { SidebarInfo } from './components/SidebarInfo';
import { HolidayCalendar } from './components/HolidayCalendar';
import { ControlBar } from './components/ControlBar';
import { ScheduleModal } from './components/ScheduleModal';
import { AlarmsWidget } from './components/AlarmsWidget';
import { ToolsMenu } from './components/ToolsMenu';
import { useAlarms } from './hooks/useAlarms';
import { calcularDiasHabiles, sumarDiasHabiles } from './hooks/useClocksManager';
import { getIconSvg } from '../../../shared/utils/iconSvgString';
import { buildSchedulePayload, calculateLegalLimit } from './utils/scheduleUtils';
import { GanttModal } from './components/gantt/GanttModal';

import FUN_SERVICE from '../api/fun.service';

import './centralClocks.css';
import './gantt.css';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Icon } from '@/shared/components/icon';
import { getLicenseCompletionClock } from '../documental/shared/processClosure.helpers';

import { swalLoading, swalSuccess, swalError, swalConfirm, swalClose, swalFormDialog, Swal } from '../../../shared/utils/swalAdapter';
const _GLOBAL_ID = import.meta.env.VITE_GLOBAL_ID;

const getClockEditKey = (value, rowIndex) => `${String(value?.state ?? 'none')}::${String(value?.version ?? 'base')}::${rowIndex}`;

const OPTIONAL_CLOCK_COLUMNS = [
  { key: 'nextStep', label: 'Siguiente paso' },
  { key: 'scheduledAlarm', label: 'Alarma programada' },
  { key: 'scheduledLimit', label: 'Límite programado' },
];

export default function EXP_CLOCKS(props) {
  const { swaMsg, currentItem, currentVersion, outCodes } = props;
  const [clocksData, setClocksData] = useState([]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [sidebarHeight, setSidebarHeight] = useState('auto');

  const [showTimeTravel, setShowTimeTravel] = useState(false);
  const [showAlarms, setShowAlarms] = useState(false); // Cerrado por defecto; se abre desde el botón flotante.
  const [showCalendar, setShowCalendar] = useState(false);

  const [systemDate, setSystemDate] = useState(dayjs().format('YYYY-MM-DD'));

  // Estado para secciones colapsables (Acordeón)
  const [collapsedSections, setCollapsedSections] = useState({});

  // ID fase activa para el resaltado
  const [activePhaseId, setActivePhaseId] = useState(null);
  const [showGanttModal, setShowGanttModal] = useState(false);
  const [visibleColumns, setVisibleColumns] = useState(() => ({ ...DEFAULT_CLOCK_COLUMN_VISIBILITY }));
  const [pendingDateEdits, setPendingDateEdits] = useState({});
  const [isSavingPendingDates, setIsSavingPendingDates] = useState(false);
  const [archiveDate, setArchiveDate] = useState('');

  const sidebarRef = useRef(null);
  // Clock saves still waiting for the backend, by clock (state::version): { payload, promise }.
  const clockSavesInFlight = useRef(new Map());

  // --- NUEVO: Refs para sincronización de scroll ---
  const tableScrollRef = useRef(null);
  const topScrollRef = useRef(null);
  const contentRef = useRef(null); // Ref para el contenido que define el ancho

  const { scheduleConfig, saveScheduleConfig, clearScheduleConfig, hasSchedule } = useScheduleConfig(currentItem?.id, currentItem?.schedule_config);

  useEffect(() => {
    setPendingDateEdits({});
  }, [currentItem?.id]);

  const clearPendingDateEdit = useCallback((value, rowIndex) => {
    const editKey = getClockEditKey(value, rowIndex);
    setPendingDateEdits(prev => {
      if (!prev[editKey]) return prev;
      const next = { ...prev };
      delete next[editKey];
      return next;
    });
  }, []);

  const updatePendingDateEdit = useCallback((value, rowIndex, nextDate, originalDate) => {
    if (value?.state === false || value?.state == null) return;

    const editKey = getClockEditKey(value, rowIndex);
    const normalizedNext = String(nextDate || '').trim();
    const normalizedOriginal = String(originalDate || '').trim();

    setPendingDateEdits(prev => {
      if (normalizedNext === normalizedOriginal) {
        if (!prev[editKey]) return prev;
        const next = { ...prev };
        delete next[editKey];
        return next;
      }

      return {
        ...prev,
        [editKey]: {
          value,
          rowIndex,
          dateValue: normalizedNext,
        },
      };
    });
  }, []);

  const toggleOptionalColumn = useCallback((columnKey) => {
    setVisibleColumns(prev => ({
      ...prev,
      [columnKey]: !prev[columnKey],
    }));
  }, []);

  // --- NUEVO: useEffect para sincronizar los scrolls ---
  useEffect(() => {
    const tableEl = tableScrollRef.current;
    const topEl = topScrollRef.current;
    if (!tableEl || !topEl) return;

    let isSyncing = false; // Flag para evitar bucles infinitos

    const handleTableScroll = () => {
      if (!isSyncing) {
        isSyncing = true;
        topEl.scrollLeft = tableEl.scrollLeft;
        requestAnimationFrame(() => { isSyncing = false; });
      }
    };

    const handleTopScroll = () => {
      if (!isSyncing) {
        isSyncing = true;
        tableEl.scrollLeft = topEl.scrollLeft;
        requestAnimationFrame(() => { isSyncing = false; });
      }
    };

    tableEl.addEventListener('scroll', handleTableScroll);
    topEl.addEventListener('scroll', handleTopScroll);

    return () => {
      tableEl.removeEventListener('scroll', handleTableScroll);
      topEl.removeEventListener('scroll', handleTopScroll);
    };
  }, []);


  // SOLUCIÓN: useEffect mejorado para sincronizar estado desde las props.
  // Esta es ahora la principal fuente de verdad para clocksData.
  useEffect(() => {
    const propsClocks = currentItem?.fun_clocks || [];
    // Compara si los datos de las props son diferentes a los del estado.
    // Una comparación simple de longitud o JSON stringify es suficiente para detectar cambios.
    if (JSON.stringify(propsClocks) !== JSON.stringify(clocksData)) {
      setClocksData(propsClocks);
      // Eliminamos el refreshTrigger de aquí para no causar ciclos extra.
    }
  }, [currentItem?.fun_clocks]);


  const phaseOptions = useMemo(() => {
    const phaseOptionsClock = clocksData.find(c => String(c.state) === '1001');
    try {
      return phaseOptionsClock?.desc ? JSON.parse(phaseOptionsClock.desc) : {};
    } catch (e) {
      console.error("Error parsing phaseOptions JSON:", e);
      return {};
    }
  }, [clocksData]);

  const manager = useClocksManager(currentItem, clocksData, currentVersion, systemDate, phaseOptions);
  const completionClock = useMemo(
    () => getLicenseCompletionClock({ ...currentItem, fun_clocks: clocksData }),
    [currentItem, clocksData]
  );

  const conGI = _GLOBAL_ID === 'cb1';
  const namePayment = conGI ? 'Impuestos Municipales' : 'Impuesto Delineacion';

  const clocksToShowRaw = generateClocks({
    ...manager,
    currentItem,
    namePayment,
    conGI,
    phaseOptions
  });

  // CAMBIO: Usamos el nuevo formato de retorno del hook
  const { notificationAlarms, processAlarms, allAlarms } = useAlarms(
    manager, 
    scheduleConfig, 
    clocksToShowRaw, 
    systemDate
  );

  useEffect(() => {
    const handleResize = () => {
      if (sidebarRef.current) {
        setSidebarHeight(sidebarRef.current.offsetHeight - 44);
      }
    };

    handleResize();
    const timer = setTimeout(handleResize, 200);

    window.addEventListener('resize', handleResize);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', handleResize);
    };
  }, [clocksData, manager.canAddExtension, manager.canAddSuspension, systemDate, allAlarms]);

  // Estado para rastrear eliminaciones recientes y evitar re-sincronización inmediata
  const [recentDeletions, setRecentDeletions] = useState(new Set());
  const deletionTimeoutRef = useRef(null);
  
  // SOLUCIÓN: Ref para rastrear la última sincronización y evitar bucles
  const lastSyncRef = useRef({ formDate: null, clockDate: null, syncing: false });

  // SOLUCIÓN: useEffect mejorado para sincronización de valla
  // Este efecto sincroniza bidireccionalemente la fecha de valla entre el formulario (fun_law.sign) y el clock 503
  useEffect(() => {
    // No ejecutar si está en proceso de sincronización
    if (lastSyncRef.current.syncing) return;
    
    const syncVallaDate = () => {
      if (!currentItem || !currentItem.fun_law) return;

      const signArray = currentItem.fun_law.sign ? currentItem.fun_law.sign.split(',') : [];
      const formDate = (signArray.length > 1 && signArray[1] && signArray[1].trim()) ? signArray[1].trim() : null;

      const clock503 = (clocksData || []).find(c => String(c.state) === '503');
      const clockDate = (clock503 && clock503.date_start) ? clock503.date_start : null;

      // SOLUCIÓN: No sincronizar si el reloj fue eliminado recientemente
      if (recentDeletions.has(503)) {
        console.log('⏸️ Sincronización de valla pausada - eliminación reciente detectada');
        return;
      }
      
      // SOLUCIÓN: Verificar si ya sincronizamos estos valores para evitar ciclos
      if (lastSyncRef.current.formDate === formDate && lastSyncRef.current.clockDate === clockDate) {
        return; // Ya sincronizado, no hacer nada
      }
      
      // Actualizar ref con valores actuales
      lastSyncRef.current.formDate = formDate;
      lastSyncRef.current.clockDate = clockDate;

      // CASO 1: Las fechas son iguales - no hay nada que sincronizar
      if (formDate === clockDate) {
        return;
      }

      // CASO 2: Hay fecha en formulario pero no en reloj (o son diferentes) -> Crear/Actualizar reloj
      // Prioridad al formulario si tiene fecha y el reloj no, o si son diferentes
      if (formDate && formDate !== clockDate) {
        console.log('📝 Sincronizando valla: formulario → reloj', { formDate, clockDate });
        lastSyncRef.current.syncing = true;
        
        const formData = new FormData();
        formData.set('date_start', formDate);
        formData.set('state', 503);
        formData.set('name', 'Instalación y Registro de la Valla Informativa');
        formData.set('desc', 'Instalación de la valla informativa del proyecto');
        
        // Actualizar el ref después de la llamada
        manage_clock(false, 503, undefined, formData, true);
        
        // Resetear flag de sincronización después de un delay
        setTimeout(() => {
          lastSyncRef.current.syncing = false;
        }, 500);
        return;
      } 
      
      // CASO 3: Hay fecha en reloj pero no en formulario -> Actualizar formulario
      if (clockDate && !formDate) {
        console.log('📝 Sincronizando valla: reloj → formulario', { clockDate, formDate });
        lastSyncRef.current.syncing = true;
        
        const funLawId = currentItem.fun_law.id;
        if (!funLawId) {
          lastSyncRef.current.syncing = false;
          return;
        }

        const newSign = [signArray[0] || '-1', clockDate].join(',');

        const formData = new FormData();
        formData.set('sign', newSign);

        FUN_SERVICE.update_sign(funLawId, formData)
          .then(response => {
            if (response.data === 'OK') {
              props.requestUpdate(currentItem.id);
            }
          })
          .catch(e => console.error("Error sincronizando formulario desde reloj:", e))
          .finally(() => {
            setTimeout(() => {
              lastSyncRef.current.syncing = false;
            }, 500);
          });
      }
    };

    // Usar un debounce más largo para evitar múltiples ejecuciones
    const timer = setTimeout(syncVallaDate, 300);
    return () => clearTimeout(timer);
  }, [currentItem?.fun_law?.sign, clocksData, recentDeletions]);

  const { getClock, getClockVersion, availableSuspensionTypes, totalSuspensionDays, suspensionPreActa, suspensionPostActa } = manager;

  useEffect(() => {
    setArchiveDate(getClock(101)?.date_start || '');
  }, [currentItem?.id, clocksData]);

  const filterAfterDesist = (items) => {
    if (!manager.isDesisted) return items;

    let skip = false;
    let inDesistBlock = false;
    const res = [];

    items.forEach((item) => {
      const titleUpper = (item.title || '').toUpperCase();

      if (titleUpper.includes('EJECUTORIA')) {
        skip = false;
        inDesistBlock = false;
        res.push(item);
        return;
      }

      if (titleUpper.includes('DESIST')) {
        skip = false;
        inDesistBlock = true;
        res.push(item);
        return;
      }

      if (item.title && !titleUpper.includes('DESIST')) {
        if (inDesistBlock) {
          skip = true;
          inDesistBlock = false;
        }
      }

      if (!skip) res.push(item);
    });

    return res;
  };

  const clocksToShow = filterAfterDesist(clocksToShowRaw);

  const toggleSection = (title) => {
    setCollapsedSections(prev => ({
      ...prev,
      [title]: !prev[title]
    }));
  };
  
  const applyLocalClockChange = (state, changes, version) => {
    setClocksData(prev => {
      const arr = Array.isArray(prev) ? [...prev] : [];
      const idx = arr.findIndex(c => String(c.state) === String(state) && (version !== undefined ? String(c.version) === String(version) : true));

      let newClock;
      if (idx >= 0) {
        newClock = { ...arr[idx], ...changes };
        arr[idx] = newClock;
      } else {
        newClock = { ...changes, state, version };
        arr.push(newClock);
      }

      if (String(state) === '1001') setRefreshTrigger(p => p + 1);
      return arr;
    });
  };

  // SOLUCIÓN: save_clock ahora puede recibir valor explícito desde el botón global o leer el DOM en blur.
  const save_clock = (value, i, dateOverride) => {
    if (value.state === false || value.state == null) return Promise.resolve(false);
    
    const dateInput = document.getElementById("clock_exp_date_" + i);
    const dateVal = dateOverride !== undefined
      ? String(dateOverride || '').trim()
      : dateInput ? String(dateInput.value || '').trim() : '';
    
    // Obtener el valor actual del clock para comparar
    const currentClock = value.version !== undefined
      ? getClockVersion(value.state, value.version)
      : getClock(value.state);
    const currentDate = currentClock?.date_start ?? '';
    
    // SOLUCIÓN: Solo guardar si hay un cambio real en la fecha
    if (dateVal === currentDate) {
      console.log('⏭️ save_clock: Sin cambios, omitiendo guardado');
      clearPendingDateEdit(value, i);
      return Promise.resolve(false);
    }
    
    var formDataClock = new FormData();

    if (dateVal) formDataClock.set('date_start', dateVal);
    else formDataClock.set('date_start', ''); // Permitir borrar fecha
    
    formDataClock.set('state', value.state);

    if (value.version !== undefined) {
      formDataClock.set('version', value.version);
    }

    let descBase = value.desc || '';
    if (value.state === 350 || value.state === 351) {
        if (dateVal) {
            const startSusp = (value.state === 350) ? suspensionPreActa.start?.date_start : suspensionPostActa.start?.date_start;
            if (startSusp) {
                const days = calcularDiasHabiles(startSusp, dateVal, true);
                descBase = `Fin de suspensión (${days} día(s) hábiles)`;
            }
        } else {
            descBase = `Finalización de suspensión de términos (${value.state === 350 ? 'Pre-Acta' : 'Post-Correcciones'})`;
        }
    } else if (value.state === 401) {
        if (dateVal) {
            const startExt = manager.extension.start?.date_start;
            if (startExt) {
                const days = sumarDiasHabiles(startExt, dateVal);
                descBase = `Fin de prórroga (${days} día(s) hábiles)`;
            }
        } else {
            descBase = 'Finalización de prórroga por complejidad técnica';
        }
    }


    formDataClock.set('desc', descBase);
    formDataClock.set('name', value.name);
    
    return manage_clock(false, value.state, value.version, formDataClock, true)
      .then((saved) => {
        if (saved) clearPendingDateEdit(value, i);
        return saved;
      });
  };

  const manage_clock = (useMySwal, findOne, version, formDataClock, triggerUpdate = false) => {
    var _CHILD = getClockVersion(findOne, version) || getClock(findOne);
    formDataClock.set('fun0Id', currentItem.id);

    // The date blur and "Guardar cambios" can save the same edit before the first save returns. While the clock has
    // no id yet, both would create a row; the same payload for the same clock reuses the save already running.
    const saveKey = `${findOne}::${version ?? 'base'}`;
    const payload = JSON.stringify(Array.from(formDataClock.entries()));
    const running = clockSavesInFlight.current.get(saveKey);
    if (running && running.payload === payload) return running.promise;

    if (useMySwal) swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });

    const onOk = () => {
      if (useMySwal) swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });

      const localChanges = {};
      ['date_start', 'desc', 'name'].forEach((field) => {
        if (formDataClock.has(field)) localChanges[field] = formDataClock.get(field);
      });
      applyLocalClockChange(findOne, localChanges, version);

      if (triggerUpdate) {
        props.requestUpdate(currentItem.id);
      }
      return true;
    };
    const onErr = (e) => {
      console.error('Error guardando clock en backend:', e);
      if (useMySwal) swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
      return false;
    };

    const request = (_CHILD && _CHILD.id)
      ? FUN_SERVICE.update_clock(_CHILD.id, formDataClock)
      : FUN_SERVICE.create_clock(formDataClock);
    const promise = request.then(r => r.data === 'OK' ? onOk() : onErr(r)).catch(onErr)
      .finally(() => {
        if (clockSavesInFlight.current.get(saveKey)?.promise === promise) clockSavesInFlight.current.delete(saveKey);
      });
    clockSavesInFlight.current.set(saveKey, { payload, promise });
    return promise;
  };

  const closeProcess = () => {
    swalConfirm({
      title: 'CERRAR SOLICITUD',
      text: '¿Está seguro de cerrar esta Solicitud?',
      icon: 'question',
      confirmButtonText: 'CERRAR',
    }).then((result) => {
      if (!result.isConfirmed) return;

      const formData = new FormData();
      formData.set('state', 100);
      swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });

      FUN_SERVICE.update(currentItem.id, formData)
        .then((response) => {
          if (response.data === 'OK') {
            swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
            props.requestUpdate(currentItem.id);
          } else {
            swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
          }
        })
        .catch((e) => {
          console.error('Error cerrando solicitud desde tiempos:', e);
          swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
        });
    });
  };

  const archiveProcess = () => {
    if (!archiveDate) {
      swalError({ title: 'Fecha requerida', text: 'Seleccione la fecha de archivación antes de continuar.', icon: 'warning' });
      return;
    }

    swalConfirm({
      title: 'ARCHIVAR SOLICITUD',
      text: '¿Está seguro de archivar esta Solicitud? No se podrá modificar de ninguna forma.',
      icon: 'question',
      confirmButtonText: 'ARCHIVAR',
    }).then((result) => {
      if (!result.isConfirmed) return;

      const formData = new FormData();
      formData.set('state', 101);
      swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });

      FUN_SERVICE.update(currentItem.id, formData)
        .then(async (response) => {
          if (response.data !== 'OK') {
            swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
            return;
          }

          const formDataClock = new FormData();
          const worker = `${window?.user?.name || ''} ${window?.user?.surname || ''}`.trim();
          formDataClock.set('date_start', archiveDate);
          formDataClock.set('name', 'ARCHIVACIÓN');
          formDataClock.set('desc', `Fue enviado al archivo por: ${worker}`);
          formDataClock.set('state', 101);

          const savedArchiveClock = await manage_clock(false, 101, undefined, formDataClock, true);
          if (savedArchiveClock) {
            swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
          }
        })
        .catch((e) => {
          console.error('Error archivando solicitud desde tiempos:', e);
          swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
        });
    });
  };

  const renderProcessClosurePanel = () => {
    const processState = Number(currentItem?.state || 0);
    const canCloseProcess = Boolean(completionClock.dateStart) && processState < 100;
    const canArchiveProcess = Boolean(completionClock.dateStart) && processState === 100;
    const isArchivedProcess = processState === 101;

    if (!completionClock.dateStart && !isArchivedProcess) return null;

    return (
      <div className="border-t border-border bg-muted/30 px-4 py-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">Cierre y archivo</p>
            <p className="text-xs text-muted-foreground">
              {isArchivedProcess
                ? 'La solicitud ya se encuentra archivada.'
                : `${completionClock.label}: ${completionClock.dateStart}`}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {canCloseProcess && (
              <Button type="button" variant="destructive" size="sm" onClick={closeProcess}>
                <Icon name="unlock-alt" size={16} />
                Finalizar proceso
              </Button>
            )}

            {canArchiveProcess && (
              <>
                <input
                  type="date"
                  className="form-control h-9 min-w-[170px] text-sm"
                  max="2100-01-01"
                  value={archiveDate}
                  onChange={(event) => setArchiveDate(event.target.value)}
                  aria-label="Fecha de archivación"
                />
                <Button type="button" size="sm" onClick={archiveProcess}>
                  <Icon name="file-archive" size={16} />
                  Archivar solicitud
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const savePendingDateChanges = async () => {
    const pendingChanges = Object.values(pendingDateEdits);
    if (pendingChanges.length === 0 || isSavingPendingDates) return;

    setIsSavingPendingDates(true);
    try {
      const results = await Promise.all(
        pendingChanges.map((change) => save_clock(change.value, change.rowIndex, change.dateValue))
      );
      const savedCount = results.filter(Boolean).length;

      if (savedCount > 0) {
        swalSuccess({
          title: 'Cambios guardados',
          text: `${savedCount} fecha${savedCount !== 1 ? 's' : ''} sincronizada${savedCount !== 1 ? 's' : ''}.`,
        });
      }
    } finally {
      setIsSavingPendingDates(false);
    }
  };

  const delete_clock = (value) => {
    swalConfirm({
      title: '¿Estás seguro?',
      text: `Se eliminará la fecha del evento "${value.name}". Esta acción no se puede deshacer.`,
      confirmButtonText: 'Sí, eliminar',
    }).then((result) => {
      if (result.isConfirmed) {
        const formDataClock = new FormData();

        formDataClock.set('state', value.state);
        if (value.version !== undefined) {
          formDataClock.set('version', value.version);
        }

        // Se establece la fecha como vacía para eliminarla en el backend.
        formDataClock.set('date_start', '');
        formDataClock.set('desc', value.desc || '');
        
        // SOLUCIÓN: Marcar como eliminado recientemente para evitar re-sincronización
        setRecentDeletions(prev => new Set(prev).add(value.state));
        
        // Limpiar la marca después de 3 segundos
        if (deletionTimeoutRef.current) {
          clearTimeout(deletionTimeoutRef.current);
        }
        deletionTimeoutRef.current = setTimeout(() => {
          setRecentDeletions(prev => {
            const newSet = new Set(prev);
            newSet.delete(value.state);
            return newSet;
          });
          console.log('🔄 Sincronización de valla reactivada');
        }, 3000);

        // CASO ESPECIAL: Si es la valla (503), también limpiar el formulario
        if (value.state === 503 && currentItem?.fun_law?.id) {
          console.log('🗑️ Eliminando valla: limpiando reloj Y formulario');
          
          const funLawId = currentItem.fun_law.id;
          const signArray = currentItem.fun_law.sign ? currentItem.fun_law.sign.split(',') : [];
          const newSign = [signArray[0] || '-1', ''].join(','); // Vaciar segunda posición

          const formDataSign = new FormData();
          formDataSign.set('sign', newSign);

          // Eliminar del formulario primero
          FUN_SERVICE.update_sign(funLawId, formDataSign)
            .then(response => {
              if (response.data === 'OK') {
                console.log('✅ Formulario de valla limpiado');
                // Luego eliminar el reloj
                manage_clock(false, value.state, value.version, formDataClock, true);
              }
            })
            .catch(e => {
              console.error("❌ Error limpiando formulario de valla:", e);
              // Intentar eliminar el reloj de todas formas
              manage_clock(false, value.state, value.version, formDataClock, true);
            });
        } else {
          // Para otros relojes, eliminar normalmente
          manage_clock(false, value.state, value.version, formDataClock, true);
        }
      }
    });
  };

  // Limpiar timeout al desmontar
  useEffect(() => {
    return () => {
      if (deletionTimeoutRef.current) {
        clearTimeout(deletionTimeoutRef.current);
      }
    };
  }, []);

  const addTimeControl = (type) => {
    if (type === 'suspension') {
      const availableDays = 10 - totalSuspensionDays;
      if (availableSuspensionTypes.length === 0) return swalError({ title: 'No disponible', text: 'No hay espacios para añadir suspensiones', icon: 'warning' });

      const typeSelectHtml = availableSuspensionTypes.length > 1
        ? `<div class="col-12"><label class="form-label">Ubicación</label><select id="susp_type" class="form-select">${availableSuspensionTypes.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}</select></div>`
        : `<input type="hidden" id="susp_type" value="${availableSuspensionTypes[0].value}">`;

      swalFormDialog({
        title: 'Nueva Suspensión de Términos',
        html: `<div class="row g-3">
            <div class="col-12"><div class="alert alert-info">${getIconSvg("fa-info-circle", 14, "me-2")}Días disponibles: <strong>${availableDays}</strong></div></div>
            ${typeSelectHtml}
            <div class="col-12"><label class="form-label">Fecha de Inicio</label><input type="date" id="susp_start" class="form-control" value="${systemDate}"/></div>
            <div class="col-12"><label class="form-label">Información Adicional</label><textarea id="susp_info" class="form-control" rows="3" placeholder="Detalles..."></textarea></div>
          </div>`,
        preConfirm: () => {
          const suspType = document.getElementById('susp_type').value;
          const startDate = document.getElementById('susp_start').value;
          if (!startDate) { Swal.showValidationMessage('La fecha de inicio es obligatoria'); return false; }
          return { suspType, startDate, info: document.getElementById('susp_info').value.trim() };
        }
      }).then(result => {
        if (result.isConfirmed) {
          const { suspType, startDate, info } = result.value;
          const isPreActa = suspType === 'pre';
          const startState = isPreActa ? 300 : 301;
          const formDataStart = new FormData();
          formDataStart.set('state', startState);
          formDataStart.set('date_start', startDate);
          formDataStart.set('desc', info || `Suspensión ${isPreActa ? 'antes' : 'después'} del acta`);
          formDataStart.set('name', `Inicio Suspensión ${isPreActa ? 'Pre-Acta' : 'Post-Acta'}`);
          // SOLUCIÓN: Sin llamada a applyLocalClockChange
          manage_clock(false, startState, false, formDataStart, true);
        }
      });

    } else if (type === 'extension') {
      swalFormDialog({
        title: 'Nueva Prórroga por Complejidad',
        html: `<div class="row g-3">
                <div class="col-12"><div class="alert alert-info">${getIconSvg("fa-clock", 14, "me-2")}Otorga hasta <strong>22 días hábiles</strong> adicionales.</div></div>
                <div class="col-12"><label class="form-label">Fecha de Inicio</label><input type="date" id="ext_start" class="form-control" value="${systemDate}"/></div>
                <div class="col-12"><label class="form-label">Fecha de Fin (Opcional)</label><input type="date" id="ext_end" class="form-control"/></div>
            </div>`,
        preConfirm: () => {
          const startDate = document.getElementById('ext_start').value;
          const endDate = document.getElementById('ext_end').value;
          if (!startDate) { Swal.showValidationMessage('La fecha de inicio es obligatoria'); return false; }
          if (endDate && dayjs(endDate).isBefore(startDate)) {
            Swal.showValidationMessage('La fecha de fin no puede ser anterior a la fecha de inicio');
            return false;
          }
          return { startDate, endDate };
        }
      }).then(result => {
        if (result.isConfirmed) {
          const { startDate, endDate } = result.value;

          const formDataStart = new FormData();
          formDataStart.set('state', 400);
          formDataStart.set('date_start', startDate);
          formDataStart.set('desc', 'Prórroga por complejidad técnica');
          formDataStart.set('name', 'Inicio Prórroga por Complejidad');
          // SOLUCIÓN: Sin llamada a applyLocalClockChange
          manage_clock(false, 400, false, formDataStart, true);

          if (endDate) {
            // CORRECCIÓN: Usar calcularDiasHabiles en lugar de dateParser_dateDiff
            // para consistencia y correcta exclusión de festivos
            const days = calcularDiasHabiles(startDate, endDate, true);
            const formDataEnd = new FormData();
            formDataEnd.set('state', 401);
            formDataEnd.set('date_start', endDate);
            formDataEnd.set('desc', `Fin de prórroga (${days} día(s) hábiles)`);
            formDataEnd.set('name', 'Fin Prórroga por Complejidad');
            // SOLUCIÓN: Sin llamada a applyLocalClockChange. El setTimeout con requestUpdate() en la primera llamada será suficiente.
            setTimeout(() => manage_clock(false, 401, false, formDataEnd, true), 200);
          }
        }
      });
    }
  };
  
    const openScheduleModal = () => {
    let localScheduleData = scheduleConfig?.times || {};

    const modalContainer = document.createElement('div');
    modalContainer.id = 'schedule-modal-root';
    modalContainer.className = 'schedule-modal-wrapper'; // Clase para estilos específicos

    const handleScheduleChange = (newSchedule) => {
      localScheduleData = newSchedule;
    };

    const legalLimits = {};

    clocksToShow.forEach(clockValue => {
      if (!clockValue.title && clockValue.state !== undefined && clockValue.state !== false) {
        const limitDate = calculateLegalLimit(clockValue.state, clockValue, manager);

        if (limitDate) {
          legalLimits[clockValue.state] = {
            limitDate: limitDate
          };
        }
      }
    });

    swalFormDialog({
      title: 'Programar Tiempos del Proceso',
      html: modalContainer,
      width: '90vw',
      showDenyButton: hasSchedule,
      confirmButtonText: 'Guardar Programación',
      denyButtonText: 'Eliminar Programación',
      customClass: {
        popup: 'swal2-themed schedule-modal-popup',
        confirmButton: 'swal2-confirm-themed',
        cancelButton: 'swal2-cancel-themed',
      },
      didOpen: () => {
        const modalRoot = createRoot(modalContainer);
        modalContainer._reactRoot = modalRoot;
        modalRoot.render(
          <ScheduleModal
            clocksToShow={clocksToShow}
            currentItem={currentItem}
            manager={manager}
            scheduleConfig={scheduleConfig}
            onScheduleChange={handleScheduleChange}
            legalLimits={legalLimits}
          />
        );
      },
      preConfirm: () => {
        if (Object.keys(localScheduleData).length === 0) {
          Swal.showValidationMessage('Debes programar al menos un tiempo antes de guardar');
          return false;
        }
        return localScheduleData;
      },
      willClose: () => {
        if (modalContainer._reactRoot) {
          modalContainer._reactRoot.unmount();
        }
      }
    }).then((result) => {
      if (result.isConfirmed && result.value) {
        const payload = buildSchedulePayload(result.value, currentItem);
        swalLoading({
          title: 'Guardando...',
          text: 'Por favor espera mientras guardamos la programación',
        });
        const formData = new FormData();
        formData.append('scheduleConfig', JSON.stringify(payload));
        FUN_SERVICE.updateSchedule(currentItem.id, formData)
          .then(response => {
            if (response.data === 'OK' || response.status === 200) {
              saveScheduleConfig(payload);
              setRefreshTrigger(prev => prev + 1);
              const scheduledCount = Object.keys(result.value).length;
              swalSuccess({
                title: 'Programación Guardada',
                text: `${scheduledCount} tiempo${scheduledCount !== 1 ? 's' : ''} programado${scheduledCount !== 1 ? 's' : ''}. La columna "Límite Programado" mostrará las fechas calculadas.`,
              });
            } else {
              throw new Error('Respuesta inesperada del servidor');
            }
          })
          .catch(error => {
            console.error('Error guardando programación:', error);
            swalError({
              title: 'Error al Guardar',
              text: 'No se pudo guardar la programación. Por favor intenta nuevamente.',
            });
          });
      } else if (result.isDenied) {
        swalConfirm({
          title: '¿Estás seguro?',
          text: 'Se eliminará toda la programación de tiempos para este expediente.',
          confirmButtonText: 'Sí, eliminar',
        }).then((confirmResult) => {
          if (confirmResult.isConfirmed) {
            const formData = new FormData();
            formData.append('scheduleConfig', JSON.stringify(null));

            FUN_SERVICE.updateSchedule(currentItem.id, formData)
              .then(() => {
                clearScheduleConfig();
                setRefreshTrigger(prev => prev + 1);

                swalSuccess({
                  title: 'Programación Eliminada',
                  text: 'Se ha eliminado la configuración de programación del proceso.',
                });
              })
              .catch(error => {
                console.error('Error eliminando programación:', error);
                swalError({
                  title: 'Error',
                  text: 'No se pudo eliminar la programación.',
                });
              });
          }
        });
      }
    });
  };

  const handleOptionChange = (phaseKey, option, value) => {
    let allOptions = { ...(phaseOptions || {}) };

    if (!allOptions[phaseKey]) allOptions[phaseKey] = {};

    let phaseSpecificOptions = { ...allOptions[phaseKey], [option]: value };

    if (option === 'notificationType' && value === 'comunicar') {
      phaseSpecificOptions.byAviso = false;
    }

    const newAllOptions = { ...allOptions, [phaseKey]: phaseSpecificOptions };
    const newDesc = JSON.stringify(newAllOptions);

    applyLocalClockChange('1001', { name: 'phase_options', desc: newDesc }, undefined);

    const formData = new FormData();
    formData.set('name', 'phase_options');
    formData.set('desc', newDesc);
    formData.set('state', '1001');
    manage_clock(false, '1001', undefined, formData, true);
  };

  const _FIND_6 = (id) => (currentItem.fun_6s || []).find(f => f.id == id) || null;
  const _CHILD_6_SELECT = () => (currentItem.fun_6s || []).map(f => <option key={f.id} value={f.id}>{f.description}</option>);

  const getNewestDate = (states) => {
    let newDate = null;
    states.forEach((element) => {
      const date = getClock(element)?.date_start;
      if (!newDate && date) newDate = date;
      else if (date && dayjs(date).isAfter(newDate)) newDate = date;
    });
    return newDate;
  };

  const handleDateChange = (newDate) => {
    setSystemDate(newDate);
  };

  const handleDateShift = (days) => {
    setSystemDate(prevDate => dayjs(prevDate).add(days, 'days').format('YYYY-MM-DD'));
  };

  const resetDate = () => {
    setSystemDate(dayjs().format('YYYY-MM-DD'));
  };

  const renderClockList = () => {
    let isCurrentGroupCollapsed = false;

    const activePhase = (manager.processPhases || []).find(p => p.id === activePhaseId);
    const activeRelatedStates = activePhase ? (activePhase.relatedStates || []) : [];

    const renderOptionsRibbon = (phaseKey) => {
      const phaseSpecificOptions = phaseOptions[phaseKey] || {};
      const notificationType = phaseSpecificOptions.notificationType || 'notificar';
      const byAviso = phaseSpecificOptions.byAviso === true;

      return (
        <div className="section-options" onClick={(e) => e.stopPropagation()}>
          <div className="compact-radio-group">
            <div className="form-check">
              <input
                type="radio"
                className="form-check-input"
                name={`notificationType_${phaseKey}`}
                id={`type_notificar_${phaseKey}`}
                value="notificar"
                checked={notificationType === 'notificar'}
                onChange={() => handleOptionChange(phaseKey, 'notificationType', 'notificar')}
              />
              <label className="form-check-label" htmlFor={`type_notificar_${phaseKey}`}>Notificar</label>
            </div>
            <div className="form-check">
              <input
                type="radio"
                className="form-check-input"
                name={`notificationType_${phaseKey}`}
                id={`type_comunicar_${phaseKey}`}
                value="comunicar"
                checked={notificationType === 'comunicar'}
                onChange={() => handleOptionChange(phaseKey, 'notificationType', 'comunicar')}
              />
              <label className="form-check-label" htmlFor={`type_comunicar_${phaseKey}`}>Comunicar</label>
            </div>
          </div>

          {notificationType === 'notificar' && (
            <div className="compact-sub-option">
              <div className="form-check form-switch">
                <input
                  className="form-check-input"
                  type="checkbox"
                  role="switch"
                  id={`checkByAviso_${phaseKey}`}
                  checked={byAviso}
                  onChange={(e) => handleOptionChange(phaseKey, 'byAviso', e.target.checked)}
                />
                <label className="form-check-label" htmlFor={`checkByAviso_${phaseKey}`}>Por Aviso</label>
              </div>
            </div>
          )}
        </div>
      );
    };

    return clocksToShow.map((value, i) => {
      const clock = value.version !== undefined
        ? getClockVersion(value.state, value.version)
        : getClock(value.state);

      // TITULOS / SECCIONES
      if (value.title) {
        if (value.show === false) {
          isCurrentGroupCollapsed = true;
          return null;
        }

        const isCollapsed = collapsedSections[value.title];
        isCurrentGroupCollapsed = isCollapsed;

        const isEstudioValla = value.title === 'Estudio y Observaciones';
        const isRevisionCorrecciones = value.title === 'Revisión y Viabilidad';

        // Determinar si la sección está activa
        const sectionStates = [];
        for (let j = i + 1; j < clocksToShow.length; j++) {
            if (clocksToShow[j].title) break;
            if (clocksToShow[j].state !== false && clocksToShow[j].state !== undefined) {
                sectionStates.push(clocksToShow[j].state);
            }
        }
        const isSectionInActivePhase = activeRelatedStates.some(st => sectionStates.includes(st));
        const titleClassName = `fw-normal ${isSectionInActivePhase ? 'title-highlight' : ''}`;
        const BlockClassName = `exp-section-header ${isSectionInActivePhase ? 'active-title-container' : ''}`;

        return (
          <div
            key={`section-${i}`}
            className={BlockClassName}
            onClick={() => toggleSection(value.title)}
          >
            <div className="d-flex align-items-center">
              <Icon name={isCollapsed ? 'chevron-right' : 'chevron-down'} size={16} className="me-1 text-muted" />
              <span className={titleClassName}>{value.title}</span>
            </div>

            {!isCollapsed && isEstudioValla && renderOptionsRibbon('phase_estudio')}
            {!isCollapsed && isRevisionCorrecciones && renderOptionsRibbon('phase_correcciones')}
          </div>
        );
      }

      if (isCurrentGroupCollapsed) return null;

      const isRowInActivePhase = activeRelatedStates.includes(value.state);

      return (
        <ClockRow
          key={`row-${i}-${value.state ?? 'no-state'}-${value.version ?? 'no-version'}-${refreshTrigger}-${systemDate}`}
          value={value}
          i={i}
          clock={clock}
          onSave={save_clock}
          onDelete={delete_clock}
          outCodes={outCodes}
          _CHILD_6_SELECT={_CHILD_6_SELECT}
          _FIND_6={_FIND_6}
          helpers={{ getClock, getNewestDate, ...manager, currentItem, clocksData, clocksToShow }}
          scheduleConfig={scheduleConfig}
          systemDate={systemDate}
          isHighlighted={isRowInActivePhase}
          visibleColumns={visibleColumns}
          onDateDraftChange={updatePendingDateEdit}
        />
      );
    });
  };

  const handleToolAction = (action) => {
    switch (action) {
        case 'suspension':
            if (manager.canAddSuspension) addTimeControl('suspension');
            break;
        case 'extension':
            if (manager.canAddExtension) addTimeControl('extension');
            break;
        case 'schedule':
            openScheduleModal();
            break;
        case 'gantt':
            setShowGanttModal(true);
            break;
        case 'time-travel':
            setShowTimeTravel(true);
            break;
        case 'calendar':
            setShowCalendar(prev => !prev);
            break;
        case 'breakdown':
            if(manager.curaduriaDetails) manager.curaduriaDetails.showDaysDetailsModal();
            break;
        default:
            break;
    }
};


  const radDate = currentItem?.date;
  const totalTableWidth = getClockTableWidth(visibleColumns);
  const pendingDateCount = Object.keys(pendingDateEdits).length;
  const normalizedSidebarHeight = Number.isFinite(sidebarHeight) ? Math.min(Math.max(sidebarHeight, 420), 720) : 520;
  const tableScrollHeight = `min(${normalizedSidebarHeight}px, calc(100vh - 18rem))`;

  return (
    <div className="exp-wrapper">
      {showAlarms && (
        <AlarmsWidget
          alarms={notificationAlarms} // CAMBIO: Solo alarmas de notificación
          onClose={() => setShowAlarms(false)}
        />
      )}

      {!showAlarms && notificationAlarms.length > 0 && ( // CAMBIO: Referencia a notificationAlarms
        <button className="alarms-fab" onClick={() => setShowAlarms(true)} title="Mostrar Alertas">
          <Icon name="bell" size={16} />
          <span className="fab-badge">{notificationAlarms.length}</span>
        </button>
      )}

      {showTimeTravel && (
        <div className="time-travel-floating-widget">
          <ControlBar
            timeTravel={{
              systemDate,
              onDateChange: handleDateChange,
              onDateShift: handleDateShift,
              onDateReset: resetDate,
            }}
            onClose={() => setShowTimeTravel(false)}
          />
        </div>
      )}

      <GanttModal
        isOpen={showGanttModal}
        onClose={() => setShowGanttModal(false)}
        phases={manager.processPhases}
        radDate={currentItem?.date}
        suspensionPreActa={manager.suspensionPreActa}
        suspensionPostActa={manager.suspensionPostActa}
        extension={manager.extension}
        currentItem={currentItem}
        scheduleConfig={scheduleConfig} // PASAMOS LA CONFIGURACIÓN DE HORARIOS
        manager={manager} // PASAMOS EL MANAGER COMPLETO
      />
      
      <ToolsMenu 
        onAction={handleToolAction}
        canAddSuspension={manager.canAddSuspension}
        canAddExtension={manager.canAddExtension}
        isDesisted={manager.isDesisted}
      />

      <div className="exp-container">
        <div className="exp-main-content">
          <div className="card exp-card">
            {/* --- NUEVA ESTRUCTURA DE SCROLL SUPERIOR --- */}
            <div ref={topScrollRef} className="top-scroll-wrapper">
              <div className="top-scroll-content" style={{ width: `${totalTableWidth}px` }}></div>
            </div>
            
            <div ref={tableScrollRef} className="exp-scroll" style={{ height: tableScrollHeight, maxHeight: tableScrollHeight }}>
               <div ref={contentRef} style={{ minWidth: `${totalTableWidth}px` }}>
                  <ClockTableHeader visibleColumns={visibleColumns} />
                  {renderClockList()}
               </div>
            </div>

            {renderProcessClosurePanel()}

            <div className="clock-table-footer-tools" aria-label="Herramientas de guardado y columnas de la tabla de tiempos">
              <div className="clock-save-group">
                <Button
                  type="button"
                  size="sm"
                  className="h-8"
                  disabled={pendingDateCount === 0 || isSavingPendingDates}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={savePendingDateChanges}
                >
                  <Icon name={isSavingPendingDates ? 'Loader2' : 'Save'} size={14} className={isSavingPendingDates ? 'animate-spin' : ''} />
                  Guardar cambios
                </Button>
                <span className="clock-save-status" aria-live="polite">
                  {pendingDateCount > 0
                    ? `${pendingDateCount} fecha${pendingDateCount !== 1 ? 's' : ''} pendiente${pendingDateCount !== 1 ? 's' : ''}`
                    : 'Sin cambios pendientes'}
                </span>
              </div>

              <div className="clock-column-selector" aria-label="Columnas opcionales">
                <span className="clock-column-selector-label">Mostrar columnas</span>
                {OPTIONAL_CLOCK_COLUMNS.map((column) => {
                  const checkboxId = `clock-column-${column.key}`;
                  return (
                    <div className="clock-column-toggle" key={column.key}>
                      <Checkbox
                        id={checkboxId}
                        checked={visibleColumns[column.key]}
                        onCheckedChange={() => toggleOptionalColumn(column.key)}
                      />
                      <label htmlFor={checkboxId}>{column.label}</label>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="exp-sidebar" ref={sidebarRef}>
          <SidebarInfo
            manager={manager}
            // Las acciones ahora se gestionan a través de ToolsMenu, por lo que el prop `actions` se puede eliminar.
            onActivePhaseChange={setActivePhaseId}
            activePhaseId={activePhaseId}
            onExpandGantt={() => setShowGanttModal(true)} 
            radDate={radDate}
          />
          {/* El calendario se muestra condicionalmente y flotante */}
          {showCalendar && (
            <HolidayCalendar 
              isFloating={true} 
              onClose={() => setShowCalendar(false)} 
            />
          )}
        </div>
      </div>
    </div>
  );
}
