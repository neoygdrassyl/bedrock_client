import { Fragment, useState, useEffect, useRef } from 'react';
import { Button } from '@/shared/ui/button';
import FUNService from '../../api/fun.service'
import DataTable from '@/shared/components/data-table-bridge';

import { dateParser, dateParser_timePassed, dateParser_yearsPassed } from '../../../../shared/config/customClasses/typeParse'
import VIZUALIZER from '../../../../shared/components/vizualizer.component';
const Divider = ({ children }) => <div className="dvl-divider text-center my-2"><span className="text-muted small">{children}</span></div>;
import profesionalsService from '../../../professionals/api/profesionals.service';
import { ProfessionalSearchBox } from '../../../professionals';
import FunUpdateSectionLegend from './components/FunUpdateSectionLegend.jsx';
import PartyChangeLogTable from './components/PartyChangeLogTable.jsx';
import Fun52RolePicker from './components/Fun52RolePicker.jsx';
import { useRoleEligibility } from './hooks/useRoleEligibility';
import { MANUAL_529_HINT, certifiedForLabel, certifiedHint, registryIdByCc } from './fun529Source';
import { VALIDITY_CERTIFICATE_HINT, fetchLatestValidityCertificate, isNewerCertificate } from './fun52ValidityCertificate';

const _GLOBAL_ID = import.meta.env.VITE_GLOBAL_ID;
// Positional order of fun_52.docs (5.2.11): "-1" provided on paper, "0" no document, otherwise a fun_6 id. The order
// is not the numbering of the labels (position 0 is 5.2.11.2, position 3 is 5.2.11.1).
const NEW_DOC_SELECT_IDS = ['f_52_111', 'f_52_112', 'f_52_113', 'f_52_114', 'f_52_115', 'f_52_116'];
const EDIT_DOC_SELECT_IDS = NEW_DOC_SELECT_IDS.map(id => `${id}_edit`);
// An older backend refuses 5.2.11 on creation with this message; the create is then retried without it.
const DOCS_READ_ONLY_MESSAGE = 'El campo docs es de solo lectura.';
const readDocs = (selectIds) => selectIds.map(id => document.getElementById(id).value);
// Validity certificate ("Cert. Vigencia") of the new ('') and edit ('_edit') forms: its code and issue date. ESTADO is
// set later in the legal module, never here.
const CERT_ID_INPUT = 'f_52_cert_id';
const CERT_DATE_INPUT = 'f_52_cert_date';
const certInputs = (scope) => ({
    idInput: document.getElementById(CERT_ID_INPUT + scope),
    dateInput: document.getElementById(CERT_DATE_INPUT + scope),
});
const readValidityCertificate = (scope = '') => ({
    id: (document.getElementById(CERT_ID_INPUT + scope)?.value || '').trim(),
    date: document.getElementById(CERT_DATE_INPUT + scope)?.value || '',
});
// The certificate a fun_52 row holds, as the edit inputs show it.
const rowCertificate = (row) => ({
    id: String(row?.registration_certificate_id ?? '').trim(),
    date: String(row?.registration_certificate_date ?? '').slice(0, 10),
});
// The ESTADO a lawyer can set; the server sends it back to Pendiente (NULL) when update_52 changes the certificate.
const CERTIFICATE_STATUSES = ['HABILITADO', 'INHABILITADO'];
const CERTIFICATE_STATUS_RESET_NOTE = 'Al guardar, el ESTADO del certificado volverá a Pendiente.';
const emptyCertPrefill = () => ({ controller: null, filled: null, typed: false });
// An older batch endpoint refuses the certificate fields by name ("El campo professional.registration_certificate_id
// no se puede registrar..."); the batch is then retried without them.
const CERTIFICATE_NOT_SAVED_NOTICE = 'Los profesionales se registraron, pero el servidor no admite aún el certificado de vigencia; regístrelo desde el módulo jurídico.';
const refusesCertificateFields = (e) => e?.response?.status === 400
    && /professional\.registration_certificate_(id|date)/.test(e?.response?.data?.message || '');
// Positions as the server compares them: trimmed, without trailing empty positions.
const canonicalDocs = (value) => {
    const items = (Array.isArray(value) ? value : String(value ?? '').split(',')).map(item => String(item ?? '').trim());
    while (items.length && items[items.length - 1] === '') items.pop();
    return items.join(',');
};
// The server's own message for a refused request (4xx); anything else gets the generic text.
const refusalMessage = (e, fallback) => {
    const status = e?.response?.status;
    const message = e?.response?.data?.message;
    return status >= 400 && status < 500 && typeof message === 'string' && message ? message : fallback;
};
import { Icon } from '@/shared/components/icon';
import { swalClose, swalConfirm, swalError, swalLoading, swalSuccess } from '@/shared/utils/swalAdapter';
import { formatYearsMonths, readSpecificExperience, todayIso, wholeMonthsBetween } from '@/shared/utils/specificExperience';

// Only an explicit 0 deactivates a 5.2 row: NULL (rows created without the field) counts as active, as BD PROFESIONALES
// (isSourceActive) and the legal records grid read it.
export const isFun52Active = (active) => !(active === 0 || active === '0' || active === false || active === 'false');

function FUNN51({ translation, swaMsg, globals, currentItem, currentVersion, requestUpdate }) {
    const [isNew, setIsNew] = useState(false);
    const [edit, setEdit] = useState(false);
    const [changeLogRefreshToken, setChangeLogRefreshToken] = useState(0);
    // Multi-role picker of the new form: active only for a BD PROFESIONALES pick whose eligibility loaded, while the
    // batch endpoint exists. Otherwise the form stays the single-role one.
    const [pickedRegistryId, setPickedRegistryId] = useState(null);
    const [batchUnavailable, setBatchUnavailable] = useState(false);
    const [batchBusy, setBatchBusy] = useState(false);
    const eligibility = useRoleEligibility(pickedRegistryId);
    const rolePicker = isNew && !batchUnavailable && eligibility.status === 'ready' ? eligibility.data : null;
    // "Actualizar Profesional": the BD PROFESIONALES person of the row being edited (found by its cédula, or picked
    // again in the search box) and the role chosen in 5.2.5. With certified experience in that role, 5.2.9 is taken
    // from BD PROFESIONALES and read only; otherwise it is typed (transitional, see fun529Source).
    const [editRegistry, setEditRegistry] = useState({ rowId: null, registryId: null });
    const [editRole, setEditRole] = useState(null);
    const editRegistryId = edit && editRegistry.rowId === edit.id ? editRegistry.registryId : null;
    const editEligibility = useRoleEligibility(editRegistryId);
    const edit529 = edit && editEligibility.status === 'ready' ? certifiedForLabel(editEligibility.data, editRole) : null;
    // 5.2.11 of the edited row: the stored positions and what the selects could show of them (a stored id that is not
    // among the expediente's documents shows blank).
    const editDocs = useRef({ stored: [], shown: [] });
    // Validity certificate prefill, kept apart per form ('' new, '_edit' edit): the pending request of the last BD
    // PROFESIONALES pick, the values it wrote (null once the user changes them) and whether the user typed a
    // certificate in this form. `certHint[scope]` shows the hint while the prefilled values stand.
    const certPrefill = useRef({ '': emptyCertPrefill(), '_edit': emptyCertPrefill() });
    const [certHint, setCertHint] = useState({ '': false, '_edit': false });
    const setCertFromRegistry = (scope, shown) => setCertHint((hint) => (hint[scope] === shown ? hint : { ...hint, [scope]: shown }));
    // The certificate of the row being edited, as loaded: what the edit falls back to and compares against.
    const editCertOriginal = useRef({ id: '', date: '' });
    // Whether the edit form's certificate differs from the row's (saving it resets the ESTADO).
    const [editCertChanged, setEditCertChanged] = useState(false);
    useEffect(() => () => Object.values(certPrefill.current).forEach((prefill) => prefill.controller?.abort()), []);

    useEffect(() => {
        if (edit !== false) {
            var _ITEM = edit;
            document.getElementById("f_5211_edit").value = _ITEM.name;
            document.getElementById("f_5212_edit").value = _ITEM.surname;
            document.getElementById("f_522_edit").value = _ITEM.id_number;
            document.getElementById("f_524_edit").value = _ITEM.number;
            document.getElementById("f_523_edit").value = _ITEM.email;
            document.getElementById("f_526_edit").value = _ITEM.registration;
            document.getElementById("f_527_edit").value = _ITEM.registration_date;
            document.getElementById("f_528_edit").value = _ITEM.supervision;
            document.getElementById("f_5210_edit").value = _ITEM.sanction ? 1 : 0;
            certPrefill.current['_edit'].controller?.abort();
            certPrefill.current['_edit'] = emptyCertPrefill();
            setCertFromRegistry('_edit', false);
            editCertOriginal.current = rowCertificate(_ITEM);
            document.getElementById(CERT_ID_INPUT + '_edit').value = editCertOriginal.current.id;
            document.getElementById(CERT_DATE_INPUT + '_edit').value = editCertOriginal.current.date;
            setEditCertChanged(false);

            _FILL_529_FROM_ROW(_ITEM);
            _SHOW_GENERAL_EXPERIENCE('_edit');

            let array = (_ITEM.role || '').split(',');
            let select = document.getElementById("f_525_edit");
            for (var options of select) {
                if (array.includes(options.value)) {
                    options.selected = true;
                }
            }
            setEditRole(select.value);

            // A missing position stays blank instead of keeping a previous row's value.
            const _array = (_ITEM.docs || '').split(',');
            EDIT_DOC_SELECT_IDS.forEach((selectId, index) => {
                document.getElementById(selectId).value = _array[index] ?? '';
            });
            editDocs.current = { stored: _array, shown: readDocs(EDIT_DOC_SELECT_IDS) };

        }
    }, [edit]);

    // The BD PROFESIONALES person of the edited row, by its cédula. Any failure leaves 5.2.9 manual.
    useEffect(() => {
        if (edit === false) return undefined;
        const controller = new AbortController();
        registryIdByCc(edit.id_number, { signal: controller.signal }).then((registryId) => {
            if (!controller.signal.aborted) setEditRegistry({ rowId: edit.id, registryId });
        });
        return () => controller.abort();
    }, [edit]);

    // Certified 5.2.9 for the chosen role: filled from BD PROFESIONALES (whole months; days are dropped). When the
    // role or the person changes to one without certificates, the row's own value comes back.
    useEffect(() => {
        if (edit === false) return;
        if (edit529) {
            document.getElementById("f_529_edit").value = Math.trunc(edit529.months / 12);
            document.getElementById("f_529m_edit").value = edit529.months % 12;
            document.getElementById("f_529_prev_edit").textContent = '';
        } else {
            _FILL_529_FROM_ROW(edit);
        }
    }, [edit, edit529?.months, edit529?.count]);

        var formData = new FormData();

        // DATA GETTERS
        let _SET_CHILD_52 = () => {
            var _CHILD = currentItem.fun_52s;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }
        let _GET_CHILD_6 = () => {
            var _CHILD = currentItem.fun_6s;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }

        // DATA CONVERTERS
        let _CHILD_6_SELECT = () => {
            let _LIST = _GET_CHILD_6();
            return _LIST.map((item, index) => (
                <option key={`fun6-${item.id ?? index}`} value={item.id}>{item.description}</option>
            ));
        }
        let _FIND_6 = (_ID) => {
            let _LIST = _GET_CHILD_6();
            let _CHILD = [];
            for (var i = 0; i < _LIST.length; i++) {
                if (_LIST[i].id == _ID) {
                    return _LIST[i];
                }
            }
            return _CHILD;
        }
        let _GET_DOCS_BTNS = (_item) => {
            if (!_item) return "";
            var _array = _item.split(',');
            var _COMPONENT = [];

            _COMPONENT.push(<Fragment key="document-0">{_array[0] > 0
                ?
                <VIZUALIZER url={_FIND_6(_array[0]).path + "/" + _FIND_6(_array[0]).filename} apipath={'/files/'}
                    icon={'IdCard'} color={'DeepSkyBlue'} />
                : ""}</Fragment>)

            _COMPONENT.push(<Fragment key="document-1">{_array[1] > 0
                ?
                <VIZUALIZER url={_FIND_6(_array[1]).path + "/" + _FIND_6(_array[1]).filename} apipath={'/files/'}
                    icon={'FileText'} color={'DarkOrchid'} />
                : ""}</Fragment>)

            _COMPONENT.push(<Fragment key="document-2">{_array[2] > 0
                ?
                <VIZUALIZER url={_FIND_6(_array[2]).path + "/" + _FIND_6(_array[2]).filename} apipath={'/files/'}
                    icon={'FileText'} color={'GoldenRod'} />
                : ""}</Fragment>)

            _COMPONENT.push(<Fragment key="document-3">{_array[3] > 0
                ?
                <VIZUALIZER url={_FIND_6(_array[3]).path + "/" + _FIND_6(_array[3]).filename} apipath={'/files/'}
                    icon={'FileText'} color={'LimeGreen'} />
                : ""}</Fragment>)

            _COMPONENT.push(<Fragment key="document-4">{_array[4] > 0
                ?
                <VIZUALIZER url={_FIND_6(_array[4]).path + "/" + _FIND_6(_array[4]).filename} apipath={'/files/'}
                    icon={'FileText'} color={'tomato'} />
                : ""}</Fragment>)

            _COMPONENT.push(<Fragment key="document-5">{_array[5] > 0
                ?
                <VIZUALIZER url={_FIND_6(_array[5]).path + "/" + _FIND_6(_array[5]).filename} apipath={'/files/'}
                    icon={'FileText'} color={'gray'} />
                : ""}</Fragment>)

            return <>{_COMPONENT}</>
        }
        let _REGEX_IDNUMBER = (e) => {
            let text = e.target.value
            text = text.trim();
            let regex = /^[0-9]+$/i;
            let test = regex.test(text);
            if (test) {
                var _value = Number(text).toLocaleString();
                _value = _value.replaceAll(',', '.');
                document.getElementById(e.target.id).value = _value;
            }
        }
        // 5.2.9 of the edited row as stored: shown only when it was saved as specific experience; an older value was
        // the general one.
        function _FILL_529_FROM_ROW(_ITEM) {
            document.getElementById("f_529_edit").value = '';
            document.getElementById("f_529m_edit").value = '';
            document.getElementById("f_529_prev_edit").textContent = '';
            if (_ITEM.expirience_specific) {
                document.getElementById("f_529_edit").value = Math.trunc(_ITEM.expirience / 12);
                document.getElementById("f_529m_edit").value = _ITEM.expirience % 12;
            } else if (_ITEM.expirience) {
                document.getElementById("f_529_prev_edit").textContent = `Valor anterior: ${formatYearsMonths(_ITEM.expirience)} (no cuenta como experiencia específica).`;
            }
        }
        // 5.2.9 is no longer filled from 5.2.7: 5.2.7 only tells the general experience, the limit of the specific one.
        let _SHOW_GENERAL_EXPERIENCE = (id) => {
            let general = wholeMonthsBetween(document.getElementById('f_527' + id).value, todayIso());
            document.getElementById('f_529_general' + id).textContent = general === null
                ? 'Indique 5.2.7 para conocer la experiencia general.'
                : `Experiencia general (desde 5.2.7): ${formatYearsMonths(general)}. La específica no puede superarla.`;
        }
        // Adds 5.2.9 to the request as specific experience, or returns the problem to show. An empty 5.2.9 leaves the
        // stored value alone and, when it was specific experience, stops counting it as such.
        let _SET_SPECIFIC_EXPERIENCE = (id, formData, wasSpecific) => {
            let read = readSpecificExperience(
                document.getElementById('f_529' + id).value,
                document.getElementById('f_529m' + id).value,
                document.getElementById('f_527' + id).value,
            );
            if (read.problem) return read.problem;
            if (read.empty) {
                if (wasSpecific) formData.set('expirience_specific', 'false');
                return null;
            }
            formData.set('expirience', read.months);
            formData.set('expirience_specific', 'true');
            return null;
        }

        // COMPONENTS JSX
        let _COMPONENT_NEW = () => {
            return <>
                {_PROFESIONAL_SEARCHER('')}
                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.1 Nombre</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="user" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_5211" onInput={_LEAVE_ROLE_PICKER} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.1 Apellido(s)</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="user" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_5212" onInput={_LEAVE_ROLE_PICKER} />
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.2 Cédula</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="id-card" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_522" onInput={_LEAVE_ROLE_PICKER} onBlur={(e) => { if (e.currentTarget === e.target) _REGEX_IDNUMBER(e) }} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.3 Correo Electrónico</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="envelope" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_523" />
                        </div>
                    </div>
                </div>

                {rolePicker ? <Fun52RolePicker key={rolePicker.registryId} eligibility={rolePicker} busy={batchBusy} onSubmit={newBatch52} /> : (
                <div className="row mb-3">
                    <div className="col-12">
                        <label>5.2.5 Rol que Desempeña</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="user-graduate" size={16} />
                            </span>
                            <select className="form-select" id="f_525">
                                <option>URBANIZADOR/PARCELADOR</option>
                                <option value={'URBANIZADOR O CONSTRUCTOR RESPONSABLE'}>(2021) URBANIZADOR O CONSTRUCTOR RESPONSABLE</option>
                                <option value={'DIRECTOR DE LA CONSTRUCCION'}>(2022) DIRECTOR DE LA CONSTRUCCION</option>
                                <option>ARQUITECTO PROYECTISTA</option>
                                <option>INGENIERO CIVIL DISEÑADOR ESTRUCTURAL</option>
                                <option>DISEÑADOR DE ELEMENTOS NO ESTRUCTURALES</option>
                                <option>INGENIERO CIVIL GEOTECNISTA</option>
                                <option>INGENIERO TOPOGRAFO Y/O TOPÓGRAFO</option>
                                <option>REVISOR INDEPENDIENTE DE LOS DISEÑOS ESTRUCTURALES</option>
                                <option>OTROS PROFESIONALES ESPECIALISTAS</option>
                            </select>
                        </div>
                    </div>
                </div>
                )}

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.4 Teléfono de Contacto</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="phone-alt" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_524" />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.6 No. Matrícula Profesional</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file-contract" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_526" />
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.7 Fecha expedición Matrícula</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="calendar-alt" size={16} />
                            </span>
                            <input type="date" className="form-control" max="2100-01-01" id="f_527" onChange={() => _SHOW_GENERAL_EXPERIENCE('')} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.8 ¿Sancionado?</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="check-square" size={16} />
                            </span>
                            <select className="form-select" id="f_5210">
                                <option value="0">NO</option>
                                <option value="1">SI</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label htmlFor={CERT_ID_INPUT}>ID certificado de vigencia</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file-contract" size={16} />
                            </span>
                            <input type="text" className="form-control" id={CERT_ID_INPUT} maxLength={255} onInput={() => _KEEP_TYPED_CERTIFICATE('')} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label htmlFor={CERT_DATE_INPUT}>Fecha expedición certificado de vigencia</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="calendar-alt" size={16} />
                            </span>
                            <input type="date" className="form-control" max="2100-01-01" id={CERT_DATE_INPUT} onInput={() => _KEEP_TYPED_CERTIFICATE('')} />
                        </div>
                    </div>
                    <div className="col-12" aria-live="polite">
                        {certHint[''] && <small className="text-success d-block" id="f_52_cert_source">{VALIDITY_CERTIFICATE_HINT}</small>}
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        {!rolePicker && <>
                        <label>5.2.9 Experiencia específica en el rol (Años y meses)</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                Años:
                            </span>
                            <input type="text" inputMode="numeric" maxLength={2} id="f_529" placeholder="Años" className="form-control" />
                            <span className="input-group-text bg-primary text-primary-foreground ms-1">
                                Meses:
                            </span>
                            <input type="text" inputMode="numeric" maxLength={2} id="f_529m" placeholder="Meses" className="form-control" />
                        </div>
                        <small className="text-muted d-block" id="f_529_source">{MANUAL_529_HINT}</small>
                        </>}
                        <small className="text-muted d-block" id="f_529_general">Indique 5.2.7 para conocer la experiencia general.</small>
                    </div>
                    <div className="col-6">
                        <label>5.2.10 Supervisión técnica</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="eye" size={16} />
                            </span>
                            <select className="form-select" id="f_528">
                                <option>N/A</option>
                                <option>SI</option>
                                <option>NO</option>
                            </select>
                        </div>
                    </div>
                </div>

                <Divider>DOCUMENTOS</Divider>

                <div className="row mb-2">
                    <div className="col-6">
                        <label>5.2.11.1 Relacionar Documento: Hoja de Vida</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_114" defaultValue={_GLOBAL_ID === 'cp1' ? 0 : -1}>
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.2 Relacionar Documento: Documento de Identidad</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_111" defaultValue={_GLOBAL_ID === 'cp1' ? 0 : -1}>
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.3 Relacionar Documento: Matricula</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_112" defaultValue={_GLOBAL_ID === 'cp1' ? 0 : -1}>
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.4 Relacionar Documento: Vigencia Matricular</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_113" defaultValue={_GLOBAL_ID === 'cp1' ? 0 : -1}>
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.5 Relacionar Documento: Estudios de postgrado</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_115" defaultValue={_GLOBAL_ID === 'cp1' ? 0 : -1}>
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.6 Relacionar Documento: Certificados</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_116" defaultValue={_GLOBAL_ID === 'cp1' ? "0" : "-1"}>
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                </div>
            </>
        }
        let _COMPONENT_EDIT = () => {
            return <>
                {_PROFESIONAL_SEARCHER('_edit')}
                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.1 Nombre</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="user" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_5211_edit" onInput={_LEAVE_EDIT_PICK} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.1 Apellido(s)</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="user" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_5212_edit" onInput={_LEAVE_EDIT_PICK} />
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.2 Cédula</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="id-card" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_522_edit" onInput={_LEAVE_EDIT_PICK} onBlur={(e) => { if (e.currentTarget === e.target) _REGEX_IDNUMBER(e) }} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.3 Correo Eletrónico</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="envelope" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_523_edit" />
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-12">
                        <label>5.2.5 Rol que Desempeña</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="user-graduate" size={16} />
                            </span>
                            <select className="form-select" id="f_525_edit" onChange={(e) => setEditRole(e.target.value)}>
                                <option>URBANIZADOR/PARCELADOR</option>
                                <option value={'URBANIZADOR O CONSTRUCTOR RESPONSABLE'}>(2021) URBANIZADOR O CONSTRUCTOR RESPONSABLE</option>
                                <option value={'DIRECTOR DE LA CONSTRUCCION'}>(2022) DIRECTOR DE LA CONSTRUCCION</option>
                                <option>ARQUITECTO PROYECTISTA</option>
                                <option>INGENIERO CIVIL DISEÑADOR ESTRUCTURAL</option>
                                <option>DISEÑADOR DE ELEMENTOS NO ESTRUCTURALES</option>
                                <option>INGENIERO CIVIL GEOTECNISTA</option>
                                <option>INGENIERO TOPOGRAFO Y/O TOPÓGRAFO</option>
                                <option>REVISOR INDEPENDIENTE DE LOS DISEÑOS ESTRUCTURALES</option>
                                <option>OTROS PROFESIONALES ESPECIALISTAS</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.4 Teléfono de Contacto</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="phone-alt" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_524_edit" />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.6 No. Matricula Profesional</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file-contract" size={16} />
                            </span>
                            <input type="text" className="form-control" id="f_526_edit" />
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.7 Fecha expedición Matrícula</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="calendar-alt" size={16} />
                            </span>
                            <input type="date" className="form-control" max="2100-01-01" id="f_527_edit" onChange={() => _SHOW_GENERAL_EXPERIENCE('_edit')} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.8 ¿Sancionado?</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="check-square" size={16} />
                            </span>
                            <select className="form-select" id="f_5210_edit">
                                <option value="0">NO</option>
                                <option value="1">SI</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label htmlFor={CERT_ID_INPUT + '_edit'}>ID certificado de vigencia</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file-contract" size={16} />
                            </span>
                            <input type="text" className="form-control" id={CERT_ID_INPUT + '_edit'} maxLength={255} onInput={() => _KEEP_TYPED_CERTIFICATE('_edit')} />
                        </div>
                    </div>
                    <div className="col-6">
                        <label htmlFor={CERT_DATE_INPUT + '_edit'}>Fecha expedición certificado de vigencia</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="calendar-alt" size={16} />
                            </span>
                            <input type="date" className="form-control" max="2100-01-01" id={CERT_DATE_INPUT + '_edit'} onInput={() => _KEEP_TYPED_CERTIFICATE('_edit')} />
                        </div>
                    </div>
                    <div className="col-12" aria-live="polite">
                        {certHint['_edit'] && <small className="text-success d-block" id="f_52_cert_source_edit">{VALIDITY_CERTIFICATE_HINT}</small>}
                        {editCertChanged && CERTIFICATE_STATUSES.includes(edit?.registration_certificate_status) && (
                            <small className="text-warning d-block" id="f_52_cert_status_reset_edit">{CERTIFICATE_STATUS_RESET_NOTE}</small>
                        )}
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>5.2.9 Experiencia específica en el rol (Años y meses)</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                Años:
                            </span>
                            <input type="text" inputMode="numeric" maxLength={2} id="f_529_edit" placeholder="Años" className="form-control" readOnly={Boolean(edit529)} />
                            <span className="input-group-text bg-primary text-primary-foreground ms-1">
                                Meses:
                            </span>
                            <input type="text" inputMode="numeric" maxLength={2} id="f_529m_edit" placeholder="Meses" className="form-control" readOnly={Boolean(edit529)} />
                        </div>
                        <small className={`d-block ${edit529 ? 'text-success' : 'text-muted'}`} id="f_529_source_edit">
                            {edit529 ? certifiedHint(edit529.count) : MANUAL_529_HINT}
                        </small>
                        <small className="text-muted d-block" id="f_529_general_edit">Indique 5.2.7 para conocer la experiencia general.</small>
                        <small className="text-muted d-block" id="f_529_prev_edit"></small>
                    </div>
                    <div className="col-6">
                        <label>5.2.10 Supervisión técnica</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="eye" size={16} />
                            </span>
                            <select className="form-select" id="f_528_edit">
                                <option>N/A</option>
                                <option>SI</option>
                                <option>NO</option>
                            </select>
                        </div>
                    </div>
                </div>

                <Divider>DOCUMENTOS</Divider>

                <div className="row mb-2">
                    <div className="col-6">
                        <label>5.2.11.1 Hoja de Vida</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_114_edit">
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.2 Relacionar Documento: Documento de Identidad</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_111_edit">
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.3 Relacionar Documento: Matrícula</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_112_edit">
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.4 Relacionar Documento: Vigencia Matricular</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_113_edit">
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.5 Relacionar Documento: Estudios de postgrado</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_115_edit">
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>5.2.11.6 Relacionar Documento: Certificados</label>
                        <div className="input-group my-1">
                            <span className="input-group-text bg-primary text-primary-foreground">
                                <Icon name="file" size={16} />
                            </span>
                            <select className='form-select' id="f_52_116_edit">
                                <option value="-1">APORTADO FISICAMENTE</option>
                                <option value="0">SIN DOCUMENTO</option>
                                {_CHILD_6_SELECT()}
                            </select>
                        </div>
                    </div>
                </div>
            </>
        }
        let _CHILD_52_LIST = () => {
            let _LIST = _SET_CHILD_52();
            const columns_52 = [
                {
                    name: 'NOMBRE',
                    selector: row => row.surname, // FIX: react-data-table v7→v8
                    sortable: true,
                    filterable: true,
                    center: true,
                    minWidth: '200px',
                    cell: row => <span className="text-sm">{row.name + " " + row.surname}</span>
                },
                {
                    name: 'CC/NIT',
                    selector: row => row.id_number, // FIX: react-data-table v7→v8
                    sortable: true,
                    filterable: true,
                    center: true,
                    minWidth: '150px',
                    cell: row => <span className="text-sm">{row.id_number}</span>
                },
                {
                    name: 'TELEFONO/ CELULAR',
                    selector: row => row.number, // FIX: react-data-table v7→v8
                    center: true,
                    minWidth: '150px',
                    cell: row => <span className="text-sm">{row.number}</span>
                },
                {
                    name: 'CORREO',
                    selector: row => row.email, // FIX: react-data-table v7→v8
                    center: true,
                    minWidth: '150px',
                    cell: row => <span className="text-sm">{row.email}</span>
                },
                {
                    name: 'PROFESION',
                    selector: row => row.role, // FIX: react-data-table v7→v8
                    sortable: true,
                    filterable: true,
                    center: true,
                    minWidth: '200px',
                    cell: row => <span className="text-sm">{row.role}</span>
                },
                {
                    name: 'MATRICULA',
                    selector: row => row.registration, // FIX: react-data-table v7→v8
                    center: true,
                    minWidth: '150px',
                    cell: row => <span className="text-sm">{row.registration}</span>
                },
                {
                    name: 'EXP. MATRICULA',
                    selector: row => row.registration_date, // FIX: react-data-table v7→v8
                    center: true,
                    minWidth: '150px',
                    cell: row => <span className="text-sm">{dateParser(row.registration_date)}</span>
                },
                {
                    name: 'EXPERIENCIA',
                    selector: row => row.expirience, // FIX: react-data-table v7→v8
                    center: true,
                    minWidth: '150px',
                    cell: row => <label>{Math.trunc(row.expirience / 12)} año(s)</label>
                },
                {
                    name: '¿SANCIONADO?',
                    selector: row => row.sanction, // FIX: react-data-table v7→v8
                    center: true,
                    cell: row => <span className="text-sm">{row.sanction ? <label className="text-danger fw-bold">SI</label> : "NO"}</span>
                },
                {
                    name: 'SUPERVISION',
                    selector: row => row.supervision, // FIX: react-data-table v7→v8
                    center: true,
                    cell: row => <span className="text-sm">{row.supervision}</span>
                },
                {
                    name: 'DOCUMENTOS',
                    button: true,
                    center: true,
                    minWidth: '190px',
                    cell: row => <>{_GET_DOCS_BTNS(row.docs)}</>
                },
                {
                    name: 'ESTADO',
                    button: true,
                    compact: true,
                    cell: row =>
                        <div className="form-check form-switch">
                            <input className="form-check-input" type="checkbox" aria-label="Profesional activo" checked={isFun52Active(row.active)} onChange={() => setActive_52(row)} />
                        </div>
                },
                {
                    name: 'ACCION',
                    button: true,
                    compact: true,
                    cell: row => <>
                        <span title="Modificar Item">{/* FIX: button anidado - replaced MDBBtn with span */}
                            <span 
                                role="button" 
                                tabIndex={0} 
                                className="inline-flex items-center justify-center rounded-md text-sm font-medium border border-input bg-background hover:bg-accent hover:text-accent-foreground m-0 p-2" 
                                onClick={() => setEdit(row)}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setEdit(row); }}
                                style={{cursor: 'pointer'}}>
                                <Icon name="edit" size={16} />
                            </span></span>
                        <span title="Eliminar Item">{/* FIX: button anidado - replaced MDBBtn with span */}
                            <span 
                                role="button" 
                                tabIndex={0} 
                                className="inline-flex items-center justify-center rounded-md text-sm font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 m-0 p-2" 
                                onClick={() => delete_52(row.id)}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') delete_52(row.id); }}
                                style={{cursor: 'pointer'}}>
                                <Icon name="trash-alt" size={16} />
                            </span></span>

                    </>
                },
            ]
            return <DataTable
                noDataComponent="No hay Items"
                striped="true"
                columns={columns_52}
                data={_LIST}
                highlightOnHover
                className="data-table-component"
                noHeader
            />
        }

        // Recomputes the ESTADO note of the edit form from what its certificate inputs hold now.
        let _REFRESH_EDIT_CERT_NOTE = () => {
            if (!document.getElementById(CERT_ID_INPUT + '_edit')) return;
            let certificate = readValidityCertificate('_edit');
            setEditCertChanged(certificate.id !== editCertOriginal.current.id || certificate.date !== editCertOriginal.current.date);
        }
        // Drops the pending prefill of `scope` and what it wrote: values the previous pick filled and the user left as they
        // were go back to what the form had before it (empty in the new form, the row's certificate in the edit form);
        // anything the user typed stays.
        let _DROP_CERT_PREFILL = (scope = '') => {
            let prefill = certPrefill.current[scope];
            prefill.controller?.abort();
            prefill.controller = null;
            let { idInput, dateInput } = certInputs(scope);
            if (prefill.filled && idInput && dateInput
                && idInput.value === prefill.filled.code && dateInput.value === prefill.filled.issueDate) {
                let before = scope === '_edit' ? editCertOriginal.current : { id: '', date: '' };
                idInput.value = before.id;
                dateInput.value = before.date;
            }
            prefill.filled = null;
            setCertFromRegistry(scope, false);
            if (scope === '_edit') _REFRESH_EDIT_CERT_NOTE();
        }
        // The form is gone or was reset: nothing to clear, only the pending request and the hint.
        let _FORGET_CERT_PREFILL = (scope = '') => {
            certPrefill.current[scope].controller?.abort();
            certPrefill.current[scope] = emptyCertPrefill();
            setCertFromRegistry(scope, false);
        }
        // A value the user types is theirs: no later prefill replaces it and the BD PROFESIONALES hint goes away.
        let _KEEP_TYPED_CERTIFICATE = (scope = '') => {
            certPrefill.current[scope].filled = null;
            certPrefill.current[scope].typed = true;
            setCertFromRegistry(scope, false);
            if (scope === '_edit') _REFRESH_EDIT_CERT_NOTE();
        }
        // Whether the BD certificate may go into the form. New form: only while both fields are empty (anything there was
        // typed). Edit form: never over a certificate typed in this edit; over the row's own one only when the BD one is
        // more recent (or the form has no date).
        let _CERT_PREFILL_ALLOWED = (scope, certificate, idInput, dateInput) => {
            if (scope === '_edit') return !certPrefill.current[scope].typed && isNewerCertificate(certificate, dateInput.value);
            return !idInput.value.trim() && !dateInput.value;
        }
        // The most recent "Cert. Vigencia" of a BD PROFESIONALES pick fills the code and issue date of `scope` when
        // _CERT_PREFILL_ALLOWED says so. Any failure leaves the fields as they are; an answer for an earlier pick is
        // ignored. External suggestions have no BD PROFESIONALES id and make no request.
        let _PREFILL_VALIDITY_CERTIFICATE = (suggestion, scope = '') => {
            _DROP_CERT_PREFILL(scope);
            if (suggestion.source !== 'registry' || !suggestion.registryId) return;
            let prefill = certPrefill.current[scope];
            let controller = new AbortController();
            prefill.controller = controller;
            fetchLatestValidityCertificate(suggestion.registryId, { signal: controller.signal }).then((certificate) => {
                if (controller.signal.aborted || prefill.controller !== controller) return;
                prefill.controller = null;
                let { idInput, dateInput } = certInputs(scope);
                if (!certificate || !idInput || !dateInput || !_CERT_PREFILL_ALLOWED(scope, certificate, idInput, dateInput)) return;
                idInput.value = certificate.code;
                dateInput.value = certificate.issueDate;
                prefill.filled = certificate;
                setCertFromRegistry(scope, true);
                if (scope === '_edit') _REFRESH_EDIT_CERT_NOTE();
            });
        }

        // Typing another name or cédula after a BD PROFESIONALES pick: the eligibility shown belongs to the picked
        // person, so the form goes back to the single-role one. The validity certificate prefilled for that person goes
        // too (a pending request is dropped; values the user typed stay). Fills from fillProfessional fire no input event.
        let _LEAVE_ROLE_PICKER = () => {
            setPickedRegistryId(null);
            _DROP_CERT_PREFILL('');
        };
        // The same for the edit form: another person's certificate does not stay on the row.
        let _LEAVE_EDIT_PICK = () => _DROP_CERT_PREFILL('_edit');
        let _PROFESIONAL_SEARCHER = (_scope) => {
            return <ProfessionalSearchBox onSelect={(suggestion) => fillProfessional(suggestion, _scope)} />
        }
        // FUNCTIONS AND APIS
        let new_52 = (e) => {
            e.preventDefault();
            manage_prof();
            let fun0Id = null;
            //
            formData = new FormData();
            fun0Id = currentItem.id;
            formData.set('fun0Id', fun0Id);
            let name = document.getElementById("f_5211").value;
            formData.set('name', name);
            let surname = document.getElementById("f_5212").value;
            formData.set('surname', surname);
            let id_number = document.getElementById("f_522").value;
            formData.set('id_number', id_number);
            let number = document.getElementById("f_524").value;
            formData.set('number', number);
            let email = document.getElementById("f_523").value;
            formData.set('email', email);

            // 5.2.5 THIS IS A SELECT THAT CAN BE MULTIPLE
            let role = [];
            let select = document.getElementById("f_525").selectedOptions;
            for (var option of select) {
                role.push(option.value)
            }
            formData.set('role', role);

            let registration = document.getElementById("f_526").value;
            formData.set('registration', registration);
            let registration_date = document.getElementById("f_527").value; // THIS IS A DATE
            if (registration_date) formData.set('registration_date', registration_date);
            let supervision = document.getElementById("f_528").value; // THIS IS A SELECT
            formData.set('supervision', supervision);
            let certificate = readValidityCertificate();
            if (certificate.id) formData.set('registration_certificate_id', certificate.id);
            if (certificate.date) formData.set('registration_certificate_date', certificate.date);

            let experienceProblem = _SET_SPECIFIC_EXPERIENCE('', formData, false);
            if (experienceProblem) return swalError({ title: '5.2.9 Experiencia específica', text: experienceProblem });
            let sanction = document.getElementById("f_5210").value;
            formData.set('sanction', sanction);
            formData.set('docs', readDocs(NEW_DOC_SELECT_IDS).join(','));

            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            FUNService.create_fun52(formData)
                .catch(e => {
                    if (e.response?.status !== 400 || e.response?.data?.message !== DOCS_READ_ONLY_MESSAGE) throw e;
                    formData.delete('docs');
                    return FUNService.create_fun52(formData);
                })
                .then(response => {
                    if (response.data === 'OK') {
                        _NEW_52_CREATED();
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: e.response?.data?.message || swaMsg.generic_error_text });
                });
        }
        // After a create: the success message, the refreshed list and a clean new form, role picker included. A `notice`
        // replaces the success text with a warning that still closes by itself.
        let _NEW_52_CREATED = (notice) => {
            swalSuccess(notice
                ? { title: swaMsg.publish_success_title, text: notice, icon: 'warning', timer: 8000, footer: swaMsg.text_footer }
                : { title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
            setChangeLogRefreshToken((value) => value + 1);
            requestUpdate(currentItem.id);
            document.getElementById('form_fun_52_new').reset();
            _SHOW_GENERAL_EXPERIENCE('');
            setPickedRegistryId(null);
            _FORGET_CERT_PREFILL('');
        }
        // The role picker's submit: one row per role in a single request. The general data is read from the same
        // fields new_52 reads, so the user's corrections count; the batch endpoint takes no docs (5.2.11).
        let newBatch52 = (roles) => {
            let value = (id) => document.getElementById(id).value;
            let body = {
                fun0Id: currentItem.id,
                professional: {
                    name: value("f_5211"),
                    surname: value("f_5212"),
                    id_number: value("f_522"),
                    number: value("f_524"),
                    email: value("f_523"),
                    registration: value("f_526"),
                    registration_date: value("f_527"),
                    supervision: value("f_528"),
                    sanction: value("f_5210"),
                },
                roles,
            };
            // Shared by every role row; sent only when given, so an older backend sees the body it knows.
            let certificate = readValidityCertificate();
            if (certificate.id) body.professional.registration_certificate_id = certificate.id;
            if (certificate.date) body.professional.registration_certificate_date = certificate.date;
            let withoutCertificate = () => {
                let professional = { ...body.professional };
                delete professional.registration_certificate_id;
                delete professional.registration_certificate_date;
                return { ...body, professional };
            };
            setBatchBusy(true);
            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            let certificateDropped = false;
            FUNService.create_fun52_batch(body)
                .catch(e => {
                    if (!refusesCertificateFields(e)) throw e;
                    certificateDropped = true;
                    return FUNService.create_fun52_batch(withoutCertificate());
                })
                .then(response => {
                    if (Array.isArray(response.data?.created)) {
                        response.data.created.reduce((previous, created) => manage_prof(created.role, previous), null);
                        _NEW_52_CREATED(certificateDropped ? CERTIFICATE_NOT_SAVED_NOTICE : undefined);
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                    }
                })
                .catch(e => {
                    // An older backend has no batch endpoint (a bare 404, without a server message): back to the
                    // single-role form. A 404 with a message (the expediente no longer exists) is only shown.
                    if (e.response?.status === 404 && !e.response?.data?.message) setBatchUnavailable(true);
                    swalError({ title: swaMsg.generic_eror_title, text: e.response?.data?.message || swaMsg.generic_error_text });
                })
                .finally(() => setBatchBusy(false));
        }
        let edit_52 = (e) => {
            e.preventDefault();
            formData = new FormData();

            let name = document.getElementById("f_5211_edit").value;
            formData.set('name', name);
            let surname = document.getElementById("f_5212_edit").value;
            formData.set('surname', surname);
            let id_number = document.getElementById("f_522_edit").value;
            formData.set('id_number', id_number);
            let number = document.getElementById("f_524_edit").value;
            formData.set('number', number);
            let email = document.getElementById("f_523_edit").value;
            formData.set('email', email);

            // 5.2.5 THIS IS A SELECT THAT CAN BE MULTIPLE
            let role = [];
            let select = document.getElementById("f_525_edit").selectedOptions;
            for (var option of select) {
                role.push(option.value)
            }
            formData.set('role', role);

            let registration = document.getElementById("f_526_edit").value;
            formData.set('registration', registration);
            let registration_date = document.getElementById("f_527_edit").value; // THIS IS A DATE
            formData.set('registration_date', registration_date);
            let supervision = document.getElementById("f_528_edit").value; // THIS IS A SELECT
            formData.set('supervision', supervision);
            // The certificate code and date go only when they changed; ESTADO stays as the legal module left it.
            let certificate = readValidityCertificate('_edit');
            if (certificate.id !== editCertOriginal.current.id) formData.set('registration_certificate_id', certificate.id);
            if (certificate.date !== editCertOriginal.current.date) formData.set('registration_certificate_date', certificate.date);

            let experienceProblem = _SET_SPECIFIC_EXPERIENCE('_edit', formData, Boolean(edit.expirience_specific));
            if (experienceProblem) return swalError({ title: '5.2.9 Experiencia específica', text: experienceProblem });
            let sanction = document.getElementById("f_5210_edit").value;
            formData.set('sanction', sanction);
            // 5.2.11 is sent only when the user changed a select, as the six positions; a select left as shown keeps
            // its stored value, even one it could not show.
            let shownDocs = editDocs.current.shown;
            let docs = readDocs(EDIT_DOC_SELECT_IDS).map((value, index) => (
                value === shownDocs[index] ? String(editDocs.current.stored[index] ?? '').trim() : value
            ));
            if (canonicalDocs(docs) !== canonicalDocs(edit.docs)) formData.set('docs', docs.join(','));

            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            FUNService.update_52(edit.id, formData)
                .then(response => {
                    if (response.data === 'OK') {
                        swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                        setChangeLogRefreshToken((value) => value + 1);
                        requestUpdate(currentItem.id);
                        setEdit(false);
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: e.response?.data?.message || swaMsg.generic_error_text });
                });
        }
        let delete_52 = (id) => {
            swalConfirm({
                title: "ELIMINAR ESTE ITEM",
                text: "¿Esta seguro de eliminar de forma permanente este item?",
                icon: 'question',
                confirmButtonText: "ELIMINAR",
            }).then(SweetAlertResult => {
                if (SweetAlertResult.isConfirmed) {
                    swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
                    FUNService.delete_52(id)
                        .then(response => {
                            if (response.data === 'OK') {
                                swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                                setChangeLogRefreshToken((value) => value + 1);
                                requestUpdate(currentItem.id);
                                setEdit(false);
                            } else {
                                swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                            }
                        })
                        .catch(e => {
                            console.log(e);
                            swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                        });
                }
            });
        }
        // The switch is controlled by the stored value: it changes only when the refreshed row says so.
        let setActive_52 = (item) => {
            formData = new FormData();
            let id = item.id
            let active = isFun52Active(item.active) ? 0 : 1;
            formData.set('active', active);
            FUNService.update_52(id, formData)
                .then(response => {
                    if (response.data === 'OK') {
                        swalClose();
                        setChangeLogRefreshToken((value) => value + 1);
                        requestUpdate(currentItem.id)
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: refusalMessage(e, swaMsg.generic_error_text) });
                });
        }

        // `selectedRole` comes from the role picker; without it the role is read from 5.2.5. The form is read now; with
        // `after` (a previous call's promise) the request waits for it, so the picker's calls go one at a time.
        let manage_prof = (selectedRole, after) => {
            formData = new FormData();
            let _name = document.getElementById("f_5211").value;
            _name = _name.trim();
            let name = _name.substring(0, _name.indexOf(' '));
            let name_2 = _name.substring(_name.indexOf(' '), _name.length);
            formData.set('name', name.trim());
            formData.set('name_2', name_2.trim());

            let _surname = document.getElementById("f_5212").value;
            _surname = _surname.trim();
            let surname = _surname.substring(0, _surname.indexOf(' '));
            let surname_2 = _surname.substring(_surname.indexOf(' '), _surname.length);
            formData.set('surname', surname.trim());
            formData.set('surname_2', surname_2.trim());

            let id_number = document.getElementById("f_522").value;
            formData.set('id_number', id_number);
            let number = document.getElementById("f_524").value;
            formData.set('number', number);
            let email = document.getElementById("f_523").value;
            formData.set('email', email);

            let registration = document.getElementById("f_526").value;
            formData.set('registration', registration);
            let registration_date = document.getElementById("f_527").value; // THIS IS A DATE
            if (registration_date) formData.set('registration_date', registration_date);

            let role = selectedRole || '';
            let select = selectedRole ? [] : document.getElementById("f_525").selectedOptions;
            for (var option of select) {
                role = option.value;
            }

            let role_type = {
                'URBANIZADOR/PARCELADOR': 'oth',
                'URBANIZADOR O CONSTRUCTOR RESPONSABLE': 'oth',
                'DIRECTOR DE LA CONSTRUCCION': 'oth',
                'ARQUITECTO PROYECTISTA': 'arq',
                'INGENIERO CIVIL DISEÑADOR ESTRUCTURAL': 'eng',
                'DISEÑADOR DE ELEMENTOS NO ESTRUCTURALES': 'eng',
                'INGENIERO CIVIL GEOTECNISTA': 'eng',
                'INGENIERO TOPOGRAFO Y/O TOPÓGRAFO': 'eng',
                'REVISOR INDEPENDIENTE DE LOS DISEÑOS ESTRUCTURALES': 'eng',
                'OTROS PROFESIONALES ESPECIALISTAS': 'oth',
            };
            formData.set('title', role_type[role]);
            formData.set('active', 1);

            let profData = formData;
            return (after ? after.then(() => profesionalsService.createOrFind(profData)) : profesionalsService.createOrFind(profData))
                .then(data => {
                    return
                })
                .catch((err) => {
                    console.log(err)
                });;
        }

        // Fills 5.2 from a search suggestion. An unknown sanction resets 5.2.10 to its default (NO), so a previous pick
        // never leaves its value behind.
        let fillProfessional = (suggestion, _scope) => {
            let set = (id, value) => { document.getElementById(id + _scope).value = value; };
            set("f_5211", suggestion.givenNames.toUpperCase());
            set("f_5212", suggestion.surnames.toUpperCase());
            set("f_522", suggestion.cc);
            set("f_524", suggestion.phone);
            set("f_523", suggestion.email);
            set("f_526", suggestion.registration);
            set("f_527", suggestion.registrationDate);
            set("f_5210", suggestion.sanction ? 1 : 0);
            _SHOW_GENERAL_EXPERIENCE(_scope)
            if (_scope === '' || edit) _PREFILL_VALIDITY_CERTIFICATE(suggestion, _scope);
            if (_scope === '') setPickedRegistryId(suggestion.source === 'registry' ? suggestion.registryId ?? null : null);
            if (_scope === '' && suggestion.source === 'registry') setBatchUnavailable(false);
            if (_scope === '_edit' && edit) {
                setEditRegistry({ rowId: edit.id, registryId: suggestion.source === 'registry' ? suggestion.registryId ?? null : null });
            }
        }

        return (<>
            <fieldset className="p-3">
                <FunUpdateSectionLegend id="funn_52" step="5.2">Profesionales Responsables</FunUpdateSectionLegend>

                <div className="form-check ms-5">
                    <input className="form-check-input" type="checkbox" onChange={(e) => { setIsNew(e.target.checked); setPickedRegistryId(null); setBatchUnavailable(false); _FORGET_CERT_PREFILL(''); }} />
                    <label className="form-check-label" htmlFor="flexCheckDefault">
                        Añadir nuevo Profesional
                    </label>
                </div>
                {isNew
                    ? <>
                        <form id="form_fun_52_new" onSubmit={rolePicker ? (e) => e.preventDefault() : new_52}>
                            {_COMPONENT_NEW()}
                            {!rolePicker && (
                            <div className="row mb-3 text-center">
                                <div className="col-12">
                                    <Button size="sm" className="my-3"><Icon name="file-alt" size={16} /> AÑADIR ITEM </Button>
                                </div>
                            </div>
                            )}
                        </form>
                    </>
                    : ""}

                {_CHILD_52_LIST()}
                <PartyChangeLogTable fun0Id={currentItem?.id} refreshToken={changeLogRefreshToken} section="FUN_52" title="Bitácora de cambios de Profesionales Responsables" />
                <div className="border p-2 m-2">
                    <label className="me-2">LEYENDA:</label>
                    <label className="me-2"><a><Icon name="id-card" size={16} style={{ "color": "DeepSkyBlue" }} /></a> : C.C.,</label>
                    <label className="me-2"><a><Icon name="file-alt" size={16} style={{ "color": "DarkOrchid" }} /></a> : Matrícula,</label>
                    <label className="me-2"><a><Icon name="file-alt" size={16} style={{ "color": "GoldenRod" }} /></a> : Vigencia Matricular,</label>
                    <label className="me-2"><a><Icon name="file-alt" size={16} style={{ "color": "LimeGreen" }} /></a> : Hoja de vida</label>
                    <label className="me-2"><a><Icon name="file-alt" size={16} style={{ "color": "tomato" }} /></a> : Estudios de postgrado</label>
                     <label className="me-2"><a><Icon name="file-alt" size={16} style={{ "color": "gray" }} /></a> : Certificados</label>
                </div>
                {edit
                    ? <form id="form_fun_52_edit" onSubmit={edit_52}>
                        <h3 className="my-3 text-center">Actualizar Profesional</h3>
                        {_COMPONENT_EDIT()}
                        <div className="text-center">
                            <Button size="sm" className="my-3">
                                <Icon name="share-square" size={16} /> GUARDAR CAMBIOS
                            </Button>
                        </div>
                    </form>
                    : ""}
            </fieldset>
        </>);
}

export default FUNN51;
