import { useCallback, useState, useEffect } from 'react';
import { Button } from '@/shared/ui/button';

import FUN_SERVICE from '../../api/fun.service'
import RECORD_ARCSERVICE from '../../api/record_arc.service';
import RECORD_ARC_AREAS from './record_arc_areas.component';
import EXP_AREAS_RECORD from '../exp_areas_record.component';
import RECORD_ARC_DESC from './record_arc_desc';
import { getJSONFull } from '../../../../shared/config/customClasses/typeParse';
import JSONObjectParser from '../../../../shared/config/jsons/jsonReplacer';
import RECORD_ARC_AREAS_2 from './record_arc_areas_2.component.jsx';
import { Icon } from '@/shared/components/icon';
import { swalConfirm, swalError, swalLoading, swalSuccess } from '@/shared/utils/swalAdapter';
import RichTextEditor from '@/shared/components/rich-text-editor';
import { uploadRecordArcRichTextImage } from './recordArcRichTextUpload';
import { sanitizeRichTextForLegacyJoin } from '@/shared/utils/richTextBlockNote';
import { splitValue } from '../../documental/shared/expediente-documental.utils';
import ObservationPanel from '../../../../shared/components/ObservationPanel';
import BlueprintTable from './components/BlueprintTable';
import BlueprintReviewMatrix, { blueprintReviewObservationLines, blueprintReviewPassed, blueprintReviewStatus } from './components/BlueprintReviewMatrix';
import BlueprintChecklistTable from './components/BlueprintChecklistTable';
import ExpandableTableSection from './components/ExpandableTableSection';
import { LegacyModal as Modal } from '@/shared/components/legacy-modal';
import {
    BLUEPRINT_DOCUMENT_OPTIONS,
    getBlueprintDocumentLabel,
    normalizeBlueprintDocumentState,
} from './components/blueprintDocumentStatus';

const BLUEPRINT_CATEGORIES = [
    'Arquitectónicos',
    'Georreferenciado',
    'Reloteo',
    'Parcelación',
    'Seguridad Humana (J y K)',
    'Subdivisión',
    'Topográficos',
    'Urbanísticos',
    'Movimiento de tierras',
];

const BLUEPRINT_CATEGORIES_BY_LICENSE = {
    A: ['Urbanísticos', 'Topográficos', 'Movimiento de tierras'],
    B: ['Parcelación', 'Topográficos', 'Movimiento de tierras'],
    C: ['Reloteo', 'Topográficos', 'Urbanísticos'],
    D: ['Arquitectónicos', 'Seguridad Humana (J y K)', 'Topográficos'],
    E: ['Urbanísticos', 'Topográficos'],
    F: ['Arquitectónicos', 'Seguridad Humana (J y K)', 'Topográficos'],
    G: BLUEPRINT_CATEGORIES,
};

function normalizeBlueprintCategory(category) {
    return category === 'cortes' ? '' : category || '';
}

function getBlueprintCategories(licenseTypes) {
    const types = String(licenseTypes || '').match(/[A-G]/g) || [];
    const allowed = new Set(['Georreferenciado']);

    for (const type of types) {
        for (const category of BLUEPRINT_CATEGORIES_BY_LICENSE[type] || []) {
            allowed.add(category);
        }
    }

    return BLUEPRINT_CATEGORIES.filter(category => allowed.has(category));
}

function RECORD_ARC_33({ translation, swaMsg, globals, currentItem, currentVersion, currentRecord, currentVersionR, _FUN_R, requestUpdateRecord, requestUpdate }) {
    const [new_area, setNewArea] = useState(false);
    const [new_blueprint, setNewBlueprint] = useState(false);
    const [edit_area, setEditArea] = useState(false);
    const [edit_blueprint, setEditBlueprint] = useState(false);
    const [blueprintReviewOpen, setBlueprintReviewOpen] = useState(false);
    const [blueprintReviewSaving, setBlueprintReviewSaving] = useState(false);
    const [blueprintHistoryOpen, setBlueprintHistoryOpen] = useState(false);
    const [blueprintHistorySnapshot, setBlueprintHistorySnapshot] = useState(null);
    const [sort, setSort] = useState('asc');
    const [sort2, setSort2] = useState('asc');
    const [fillActive, setFillActive] = useState('tab2');
    const [dynamicState, setDynamicState] = useState({});
    const uploadRichTextImage = useCallback((file) => uploadRecordArcRichTextImage(file, currentItem), [currentItem]);

    useEffect(() => {
        if (edit_blueprint !== false) {
            var _ITEM = edit_blueprint;
            document.getElementById("r_a_33_blueprint_1_edit").value = _ITEM.id_public;
            document.getElementById("r_a_33_blueprint_2_edit").value = _ITEM.use;
            document.getElementById("r_a_33_blueprint_3_edit").value = _ITEM.scale;
            document.getElementById("r_a_33_blueprint_6_edit").value = _ITEM.date || '';
            document.getElementById("r_a_33_blueprint_4_edit").value = normalizeBlueprintCategory(_ITEM.category);
            document.getElementById("r_a_33_blueprint_5_edit").value = normalizeBlueprintDocumentState(_ITEM.id6_blueprint);
            //document.getElementById("r_a_33_blueprint_6_edit").value = _ITEM.active == 1 ? 1 : 0;
        }
    }, [edit_blueprint]);
        // DATA GETERS
        let _GET_CHILD_33_AREAS = () => {
            var _CHILD = currentRecord.record_arc_33_areas;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }
        let _GET_CHILD_33_AREAS_BLUEPRINTS = () => {
            var _LIST = _GET_CHILD_33_AREAS();
            var _AREAS = [];
            if (_LIST) {
                for (var i = 0; i < _LIST.length; i++) {
                    if (_LIST[i].type == "blueprint") {
                        _AREAS.push(_LIST[i])
                    }
                }
            }
            return _AREAS;
        }

        let _GET_CHILD_35_PARKING = () => {
            var _CHILD = currentRecord.record_arc_35_parkings;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }

        let _GET_SELECT_COLOR_VALUE = (_VALUE) => {
            if (_VALUE == '0') {
                return 'form-select text-danger form-select-sm';
            }
            if (_VALUE == '1') {
                return 'form-select text-success form-select-sm';
            }
            if (_VALUE == '2') {
                return 'form-select text-warning form-select-sm';
            }
            return 'form-select form-select-sm';

        }
        let LOAD_STEP = (_id_public) => {
            var _CHILD = Array.isArray(currentRecord.record_arc_steps) ? currentRecord.record_arc_steps : [];
            for (var i = 0; i < _CHILD.length; i++) {
                if (_CHILD[i].version == currentVersionR && _CHILD[i].id_public == _id_public) return _CHILD[i]
            }
            return []
        }
        let _GET_STEP_TYPE = (_id_public, _type) => {
            var STEP = LOAD_STEP(_id_public);
            if (!STEP.id) return [];
            return splitValue(STEP[_type], ';');
        }
        let _GET_STEP_TYPE_JSON = (_id_public) => {
            var STEP = LOAD_STEP(_id_public);
            if (!STEP.id) return {};
            var value = STEP['json']
            if (!value) return {};
            value = JSON.parse(JSON.parse(value));
            return value
        }
        let _GET_BLUEPRINT_REVIEW_DOCUMENT = () => {
            const step = LOAD_STEP('s33_blueprint_review');
            const saved = getJSONFull(step.json) || {};
            if (saved.schemaVersion === 2 && saved.draft && Array.isArray(saved.snapshots)) return saved;
            return { schemaVersion: 2, draft: saved, snapshots: [], finalizedVersion: null };
        }
        let _GET_BLUEPRINT_REVIEW = () => {
            return _GET_BLUEPRINT_REVIEW_DOCUMENT().draft;
        }
        let _SAVING_STATE = (state) => {
            if (!state) return '';
            if (state == 1) return <label className='text-warning fw-bold'><Icon name="save" size={16} /></label>;
            if (state == 2) return <label className='text-success fw-bold'><Icon name="save" size={16} /></label>;
            if (state == 3) return <label className='text-danger fw-bold'><Icon name="save" size={16} /></label>;
        }
        // COMPONENTS JSX 


        let _COMPONENT_3 = (edit = '') => {
            const licenseTypes = currentItem?.fun_1s?.[currentVersion - 1]?.tipo;
            const availableCategories = getBlueprintCategories(licenseTypes);
            const selectedCategory = edit ? normalizeBlueprintCategory(edit_blueprint?.category) : '';
            const legacyCategory = selectedCategory && !availableCategories.includes(selectedCategory)
                ? selectedCategory
                : '';

            // In the edit modal the fields wrap in responsive columns; the inline create form keeps its single row.
            const col = (inline, modal) => (edit ? modal : inline);
            return <>
                <div className={edit ? 'row g-3' : 'row'}>
                    <div className={col('col-1', 'col-4 col-md-2')}>
                        <div className="form-group">
                            <label>ID</label>
                            <input type="text" className="form-control form-control-sm" id={"r_a_33_blueprint_1" + edit} placeholder="ID" />
                        </div>
                    </div>
                    <div className={col('col-1', 'col-4 col-md-2')}>
                        <div className="form-group">
                            <label>Escala</label>
                            <input type="text" className="form-control form-control-sm" id={"r_a_33_blueprint_3" + edit} placeholder="Escala" />
                        </div>
                    </div>
                    <div className={col('col-2', 'col-4 col-md-3')}>
                        <div className="form-group">
                            <label>Fecha</label>
                            <input type="date" className="form-control form-control-sm" id={"r_a_33_blueprint_6" + edit} />
                        </div>
                    </div>
                    <div className={col('col', 'col-12 col-md-5')}>
                        <div className="form-group">
                            <label>Categoría</label>
                            <select className="form-select form-select-sm" id={"r_a_33_blueprint_4" + edit} defaultValue="">
                                <option value="" disabled>Seleccione una categoría</option>
                                {legacyCategory
                                    ? <option value={legacyCategory}>{legacyCategory} (histórica)</option>
                                    : null}
                                {availableCategories.map(category => <option key={category} value={category}>{category}</option>)}
                            </select>
                        </div>
                    </div>
                    <div className={col('col', 'col-12 col-md-7')}>
                        <div className="form-group">
                            <label>Contenido documento</label>
                            <input type="text" className="form-control form-control-sm" id={"r_a_33_blueprint_2" + edit} placeholder="Descripcion" />
                        </div>
                    </div>
                    <div className={edit ? 'col-12 col-md-5' : 'col'}>
                        <div className="form-group">
                            <label>Relacionar documento</label>
                            <select className="form-select form-select-sm" id={"r_a_33_blueprint_5" + edit} >
                                {BLUEPRINT_DOCUMENT_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                            </select>
                        </div>
                    </div>
                </div>
                <div className="row">

                </div>
            </>
        }
        let _COMPONENT_3_LIST = () => {
            let _LIST = _GET_CHILD_33_AREAS_BLUEPRINTS();
            const rows = [..._LIST].sort((a, b) => {
                    const categoryOrder = {
                        'Georreferenciado': 9,
                        'Arquitectónicos': 8,
                        'Reloteo': 7,
                        'Parcelación': 6,
                        'Seguridad Humana (J y K)': 5,
                        'Subdivisión': 4,
                        'Topográficos': 3,
                        'Urbanísticos': 2,
                        'Movimiento de tierras': 1,
                    };
                    return (categoryOrder[b.category] ?? 0) - (categoryOrder[a.category] ?? 0);
                });
            return <BlueprintTable
                rows={rows}
                renderDocument={row => getBlueprintDocumentLabel(row.id6_blueprint)}
                renderStatus={row => {
                    const status = blueprintReviewStatus(_GET_BLUEPRINT_REVIEW(), row.id);
                    const tone = { CUMPLE: 'text-success', NO_CUMPLE: 'text-danger', PENDIENTE: 'text-warning' }[status];
                    return <span className={`fw-bold ${tone}`}>{status.replace('_', ' ')}</span>;
                }}
                onEdit={setEditBlueprint}
                onDelete={row => delete_33_area(row.id, 'blueprint')}
            />
        }
        let _COMPONENT_AREAS = () => {
            return <>
                <RECORD_ARC_AREAS_2
                    translation={translation} swaMsg={swaMsg} globals={globals}
                    currentItem={currentItem}
                    currentVersion={currentVersion}
                    currentRecord={currentRecord}
                    currentVersionR={currentVersionR}
                    requestUpdateRecord={requestUpdateRecord}
                    requestUpdate={requestUpdate}
                />
            </>
        }

        let _COMPONENT_4 = () => {
            const _CHECK_ARRAY = _GET_STEP_TYPE('s33', 'check');
            const LIST = [
                { title: 'Planos arquitectónicos', items: [] },
                {
                    title: false, items: [
                        { desc: 'Anteproyecto de intervención en BIENES DE INTERÉS CULTURAL (BIC) o en inmuebles colindantes o localizados dentro de su área de influencia', i: 27 },
                    ]
                },
                {
                    title: 'Rótulo', items: [
                        { desc: 'Dirección', i: 0 },
                        { desc: 'Firma del arquitecto responsable (indispensable validez)', i: 1 },
                        { desc: 'Número de matricula del arquitecto', i: 2 },
                        { desc: 'Escala', i: 3 },
                        { desc: 'Modalidad de licencia', i: 28 },
                    ]
                },
                {
                    title: 'Características del predio', items: [
                        { desc: 'Plano de localización e identificación (georreferenciado art 365 POT)', i: 4 },
                        { desc: 'Sección vial', i: 5 },
                        { desc: 'Nomenclatura vial', i: 6 },
                        { desc: 'Linderos del predio', i: 7 },
                        { desc: 'Norte', i: 8 },
                    ]
                },
                {
                    title: 'Cuadro de áreas', items: [
                        { desc: 'Cuadro general de las áreas del proyecto arquitectónico', i: 9 },
                    ]
                },
                {
                    title: 'Plantas arquitectónicas por piso, sótano o semisótano  cubiertas', items: [
                        { desc: 'Primera planta relacionada con el espacio público', i: 10 },
                        { desc: 'Cotas totales y parciales del proyecto', i: 11 },
                        { desc: 'Ejes y elementos estructurales proyectados (Sistema estructural)', i: 12 },
                        { desc: 'Niveles', i: 13 },
                        { desc: 'Usos', i: 14 },
                        { desc: 'Indicación cortes (longitudinal, transversal relacionad con E.Público)', i: 15 },
                        { desc: 'Planta de cubierta', i: 26 },
                    ]
                },
                {
                    title: 'Cortes', items: [
                        { desc: 'Relación con el espacio público y privado', i: 16 },
                        { desc: 'Indicación de la pendiente del terreno', i: 17 },
                        { desc: 'Niveles por piso', i: 18 },
                        { desc: 'Cotas totales y parciales', i: 19 },
                        { desc: 'Ejes estructurales', i: 20 },
                    ]
                },
                {
                    title: 'Fachadas', items: [
                        { desc: 'Indicación de la pendiente el terreno', i: 21 },
                        { desc: 'Niveles por piso', i: 22 },
                        { desc: 'Cotas totales y parciales', i: 23 },
                    ]
                },
                {
                    title: false, items: [
                        { desc: 'Plantas, cortes y fachas a la misma escala', i: 24 },
                    ]
                },
                {
                    title: false, items: [
                        { desc: 'Planos arquitectónicos para el reconocimiento de la existencia de edificaciones', i: 25 },
                    ]
                },
            ]

            return LIST.map((list, i) => {
                return <div key={`s33-main-${i}`} className="row border">
                    {list.title ? <div className='col-3 text-center '><label className='fw-bold'>{list.title}</label></div> : ''}
                    <div className='col'>
                        {list.items.map((item, j) => {
                            return <div key={`s33-item-${i}-${j}`} className='row border'>
                                <div className='col'><label>{item.desc}</label></div>
                                <div className='col-2'><select className={_GET_SELECT_COLOR_VALUE(_CHECK_ARRAY[item.i])}
                                    name="s_33_checks" id={"s_33_checks_" + item.i}
                                    defaultValue={_CHECK_ARRAY[item.i]} onChange={() => manage_ra_33(false)} >
                                    <option value="0" className="text-danger">NO</option>
                                    <option value="1" className="text-success">SI</option>
                                    <option value="2" className="text-warning">NA</option>
                                </select></div>
                            </div>
                        })}
                    </div>
                </div>
            })
        }
        let _COMPONENT_4_EXTRA = () => {
            let fun_r = splitValue(_FUN_R?.code, ',');
            let fun_rc = _FUN_R ? _FUN_R.review ?? "" : "";

            let print = fun_r.includes('6603');
            let index_6003;
            let check_6003;
            if (print) index_6003 = fun_rc.lastIndexOf('6603&') + 5;
            if (print) check_6003 = fun_rc[index_6003];
            if (print) return <>
                <div className="row border" style={{ backgroundColor: 'lightgray' }}>
                    <div className='col '><label className='fw-bold'>6.6 DOCUMENTOS ADICIONALES EN LICENCIA DE CONSTRUCCIÓN - Proyecto Arquitectónico (6603)</label></div>
                    <div className='col-2'><select className={_GET_SELECT_COLOR_VALUE(check_6003)}
                        id={"fun_r_6003"}
                        value={check_6003} onChange={() => save_fun_r(false)} >
                        <option value="0" className="text-danger">NO CUMPLE</option>
                        <option value="1" className="text-success">SI CUMPLE</option>
                    </select></div>
                </div>
            </>
        }
        let _COMPONENT_4_EXTRA_2 = () => {
            const _CHECK_ARRAY = _GET_STEP_TYPE('s33_2', 'check');
            const LIST = [
                {
                    title: false, items: [
                        { i: 0, desc: 'Los planos permiten entender el proyecto y por tanto su construcción', },
                        { i: 1, desc: 'El proyecto tiene diseñado el espacio público', },
                        { i: 2, desc: 'La suma del cuadro de áreas es correcta por cada actuación urbanística solicitada', },
                        { i: 3, desc: 'La solicitud señalada es el FUN y la valla corresponder con lo revisado', },
                    ]
                },
            ]

            return LIST.map((list, i) => {
                return <div key={`s33-extra-${i}`} className="row border">
                    {list.title ? <div className='col-3 text-center '><label className='fw-bold'>{list.title}</label></div> : ''}
                    <div className='col'>
                        {list.items.map((item, j) => {
                            return <div key={`s33-extra-item-${i}-${j}`} className='row border'>
                                <div className='col'><label>{item.desc}</label></div>
                                <div className='col-2'><select className={_GET_SELECT_COLOR_VALUE(_CHECK_ARRAY[item.i])}
                                    name="s_33_2_checks" id={"s_33_2_checks_" + item.i}
                                    defaultValue={_CHECK_ARRAY[item.i]} onChange={() => manage_ra_33(false)} >
                                    <option value="0" className="text-danger">NO</option>
                                    <option value="1" className="text-success">SI</option>
                                    <option value="2" className="text-warning">NA</option>
                                </select></div>
                            </div>
                        })}
                    </div>
                </div>
            })
        }
        let _COMPONENT_CORRECTIONS = () => {
            let values = _GET_STEP_TYPE('s33', 'value');
            const reviewObservationLines = blueprintReviewObservationLines(_GET_BLUEPRINT_REVIEW(), _GET_CHILD_33_AREAS_BLUEPRINTS());
            return <div className="row">
                <div className="col-12">
                    {reviewObservationLines.length ? <section className="mb-3 rounded-md border border-border p-3" aria-label="Observaciones de la evaluación de planos">
                        <strong className="mb-2 block text-sm">Observaciones de la evaluación de planos</strong>
                        <div className="whitespace-pre-line text-sm">{reviewObservationLines.join('\n')}</div>
                    </section> : null}
                    <ObservationPanel title="Observaciones generales" collapsible={false}>
                        <RichTextEditor
                            value={values[2]}
                            hiddenName="s_33_values"
                            maxLength={2000}
                            minHeight={170}
                            placeholder="Registre observaciones generales con imágenes de apoyo si aplica"
                            uploadFile={uploadRichTextImage}
                            onBlur={() => { setDynamicState(prev => ({...prev, det: '1'})); manage_ra_33(false, 'det') }}
                            onSave={() => { setDynamicState(prev => ({...prev, det: '1'})); manage_ra_33(true, 'det') }}
                        />
                        <label>{_SAVING_STATE(dynamicState.det)}</label>
                    </ObservationPanel>
                </div>
            </div>
        }
        let _COMPONENT_5_GEO = () => {
            const _STEP = _GET_STEP_TYPE('geo', 'value');
            return <div className='row'>
                <div className="col my-1 text-end"><label>Norte</label> </div>
                <div className="col my-1"><input type="text" className="form-control" name="ra_s_geo" defaultValue={_STEP[0] ?? ''}
                    onBlur={() => manage_ra_33(false, 'coord')} /> </div>
                <div className="col my-1 text-end"><label>Este</label> </div>
                <div className="col my-1"><input type="text" className="form-control" name="ra_s_geo" defaultValue={_STEP[1] ?? ''}
                    onBlur={() => manage_ra_33(false, 'coord')} /> </div>
            </div>
        }
        let _GET_UNCATEGORIZED_BLUEPRINTS = () => _GET_CHILD_33_AREAS_BLUEPRINTS()
            .filter(blueprint => !normalizeBlueprintCategory(blueprint.category));
        let _REQUEST_BLUEPRINT_CATEGORY = (blueprint) => {
            setEditBlueprint(blueprint);
            setTimeout(() => document.getElementById('form_ra_33_blueprint_edit')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
        }
        let _OPEN_BLUEPRINT_REVIEW = () => {
            const uncategorized = _GET_UNCATEGORIZED_BLUEPRINTS();
            if (uncategorized.length) {
                swalError({
                    icon: 'warning',
                    title: 'PLANOS SIN CATEGORÍA',
                    text: `Antes de evaluar debe asignar la categoría a ${uncategorized.length === 1 ? 'el plano' : 'los planos'}: ${uncategorized.map(blueprint => blueprint.id_public || 'sin ID').join(', ')}.`,
                });
                _REQUEST_BLUEPRINT_CATEGORY(uncategorized[0]);
                return;
            }
            setBlueprintReviewOpen(true);
        }
        let _COMPONENT_BLUEPRINTS_UNCATEGORIZED = () => {
            const uncategorized = _GET_UNCATEGORIZED_BLUEPRINTS();
            if (!uncategorized.length) return null;
            return <div className="alert alert-warning py-2 mb-2" role="alert">
                <p className="mb-1 fw-bold">
                    <Icon name="AlertTriangle" size={14} className="me-1" />
                    {uncategorized.length === 1 ? 'Hay 1 plano sin categoría' : `Hay ${uncategorized.length} planos sin categoría`} (expediente histórico). Asigne la categoría para incluirlos en esta tabla y habilitar la evaluación.
                </p>
                <div className="d-flex flex-wrap gap-2">
                    {uncategorized.map(blueprint => <Button key={blueprint.id} type="button" size="sm" variant="outline" onClick={() => _REQUEST_BLUEPRINT_CATEGORY(blueprint)}>
                        <Icon name="Pencil" size={13} className="me-1" />Asignar categoría · {blueprint.id_public || 'sin ID'}
                    </Button>)}
                </div>
            </div>
        }
        let _COMPONENT_BLUEPRINTS = () => {
            const review = _GET_BLUEPRINT_REVIEW();
            const categories = _GET_CHILD_33_AREAS_BLUEPRINTS().reduce((groups, blueprint) => {
                const category = normalizeBlueprintCategory(blueprint.category);
                if (!category) return groups;
                (groups[category] || (groups[category] = [])).push(blueprint);
                return groups;
            }, {});
            const list = Object.entries(categories).map(([name, blueprints]) => ({
                name,
                count: blueprints.length,
                passed: blueprints.every(blueprint => blueprintReviewPassed(review, blueprint.id)),
                // A confirmed No cumple wins; otherwise any plano still unevaluated shows PENDIENTE EVALUAR here
                // (the report keeps two states and prints it as NO CUMPLE).
                pending: !blueprints.some(blueprint => blueprintReviewStatus(review, blueprint.id) === 'NO_CUMPLE')
                    && blueprints.some(blueprint => blueprintReviewStatus(review, blueprint.id) === 'PENDIENTE'),
            }));

            return <BlueprintChecklistTable
                items={list}
                automatic
            />
        }
        let _COMPONENT_CONTROL = () => {
            const json = _GET_STEP_TYPE_JSON('arc_control');
            const control = getJSONFull(json);

            //Default Values brought by others parts of the code

            const json34 = _GET_STEP_TYPE_JSON('s34');

            let m2 = json34.m2;
            let mainuse = json34.mainuse;
            let parkings = _GET_CHILD_35_PARKING().reduce((sum, next) => sum += next.project || 0, 0);


            return <>
                <div className="row">

                    <div className='col'>
                        <label className='fw-bold'>Planeación</label>
                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">N° Parqueaderos</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_0" min="0" step="0.01"
                                    defaultValue={control.n_parking || parkings} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">m2 Área predio</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_1" min="0" step="0.01"
                                    defaultValue={control.m2_predio || m2} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Uso Principal</label>
                            <div className="col-sm-4">
                                <input type="text" className="form-control form-control-sm" id="ra_control_data_2"
                                    defaultValue={control.main_use || mainuse} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Número de Subdivisión</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_3"
                                    defaultValue={control.n_sub} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                    </div>
                    <div className='col'>
                        <label className='fw-bold'>Ministerio de vivienda</label>
                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Bruta m2</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_4" min="0" step="0.01"
                                    defaultValue={control.m2_brute} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Neta m2</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_5" min="0" step="0.01"
                                    defaultValue={control.m2_net} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util m2</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_6" min="0" step="0.01"
                                    defaultValue={control.m2_useful} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                    </div>
                    <div className='col'>
                        <label className='fw-bold'>Ministerio de vivienda, Modalidad Urbanización</label>
                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util VIS</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_7" min="0" step="0.01"
                                    defaultValue={control.m2_vis} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util VIP</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_8" min="0" step="0.01"
                                    defaultValue={control.m2_vip} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util NO VIS</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_9" min="0" step="0.01"
                                    defaultValue={control.m2_novis} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>
                        <label className='fw-bold'>Ministerio de vivienda, Modalidad Urbanización  y Parcelación</label>
                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util Industrial</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_10" min="0" step="0.01"
                                    defaultValue={control.m2_ind} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util Com./Serv.</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_11" min="0" step="0.01"
                                    defaultValue={control.m2_com} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                        <div className="form-group row">
                            <label htmlFor="staticEmail" className="col-sm-8 col-form-label">Área Util Dotacional</label>
                            <div className="col-sm-4">
                                <input type="number" className="form-control form-control-sm" id="ra_control_data_12" min="0" step="0.01"
                                    defaultValue={control.m2_dot} onBlur={() => manage_ra_33_control('pym')} />
                            </div>
                        </div>

                    </div>
                </div>
            </>
        }


        // FUNCTIONS AND WORKING ENGINES
        var formData = new FormData();
        let get_blueprint_form_values = (edit = '') => {
            const fields = [
                ['ID', 'r_a_33_blueprint_1'],
                ['Escala', 'r_a_33_blueprint_3'],
                ['Fecha', 'r_a_33_blueprint_6'],
                ['Categoría', 'r_a_33_blueprint_4'],
                ['Contenido documento', 'r_a_33_blueprint_2'],
                ['Relacionar documento', 'r_a_33_blueprint_5'],
            ];
            const values = {};
            const missing = [];

            fields.forEach(([label, id]) => {
                const value = document.getElementById(id + edit).value.trim();
                values[id] = value;
                if (!value) missing.push(label);
            });

            if (missing.length) {
                swalError({
                    icon: 'warning',
                    title: 'COMPLETE LOS DATOS DEL PLANO',
                    text: `Debe diligenciar todos los campos antes de continuar. Faltan: ${missing.join(', ')}.`,
                });
                return false;
            }

            return values;
        }

        let new_ra_33_blueprint = (e) => {
            e.preventDefault();
            const blueprint = get_blueprint_form_values();
            if (!blueprint) return;
            formData = new FormData();
            formData.set('recordArcId', currentRecord.id);
            formData.set('type', "blueprint");

            let id_public = blueprint.r_a_33_blueprint_1;
            formData.set('id_public', id_public);
            let scale = blueprint.r_a_33_blueprint_3;
            formData.set('scale', scale);
            let date = blueprint.r_a_33_blueprint_6;
            formData.set('date', date);
            let use = blueprint.r_a_33_blueprint_2;
            formData.set('use', use);
            let category = blueprint.r_a_33_blueprint_4;
            formData.set('category', category);
            let id6_blueprint = blueprint.r_a_33_blueprint_5;
            formData.set('id6_blueprint', id6_blueprint);
            //let active = document.getElementById("r_a_33_blueprint_6").value;
            //formData.set('active', active);

            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            RECORD_ARCSERVICE.create_arc_33_area(formData)
                .then(response => {
                    if (response.data === 'OK') {
                        swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                        requestUpdateRecord(currentItem.id);
                        document.getElementById("form_ra_33_blueprint").reset();
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                });
        }
        let edit_ra_33_blueprint = (e) => {
            e.preventDefault();
            const blueprint = get_blueprint_form_values('_edit');
            if (!blueprint) return;
            formData = new FormData();
            formData.set('recordArcId', currentRecord.id);
            formData.set('type', "blueprint");

            let id_public = blueprint.r_a_33_blueprint_1;
            formData.set('id_public', id_public);
            let scale = blueprint.r_a_33_blueprint_3;
            formData.set('scale', scale);
            let date = blueprint.r_a_33_blueprint_6;
            formData.set('date', date);
            let use = blueprint.r_a_33_blueprint_2;
            formData.set('use', use);
            let category = blueprint.r_a_33_blueprint_4;
            formData.set('category', category);
            let id6_blueprint = blueprint.r_a_33_blueprint_5;
            formData.set('id6_blueprint', id6_blueprint);
            //let pos = document.getElementById("r_a_33_blueprint_6_edit").value;
            //formData.set('pos', 1);

            //let active = document.getElementById("r_a_33_blueprint_6_edit").value;
            //formData.set('active', active);

            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            RECORD_ARCSERVICE.update_arc_33_area(edit_blueprint.id, formData)
                .then(response => {
                    if (response.data === 'OK') {
                        swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                        requestUpdateRecord(currentItem.id);
                        setEditBlueprint(false);
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                });
        }
        let delete_33_area = (id, type) => {
            swalConfirm({ title: "ELIMINAR ESTE ITEM", text: "¿Esta seguro de eliminar de forma permanente este item?", icon: 'question', confirmButtonText: "ELIMINAR" }).then(SweetAlertResult => {
                if (SweetAlertResult.isConfirmed) {
                    swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
                    RECORD_ARCSERVICE.delete_33_area(id, sort, currentRecord.id, type)
                        .then(response => {
                            if (response.data === 'OK') {
                                swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                                setEditBlueprint(false);
                                requestUpdateRecord(currentItem.id);
                                setEditArea(false);
                            } else {
                                swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                            }
                        })
                        .catch(e => {
                            console.log(e);
                            swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                        });
                }
            });
        }

        let manage_ra_33 = (useSwal, state) => {

            let checks = [];
            let values = [];

            formData = new FormData();

            var checks_html = document.getElementsByName('s_33_checks');
            for (var i = 0; i < checks_html.length; i++) {
                let value = document.getElementById('s_33_checks_' + i).value
                checks.push(value)
            }
            formData.set('check', checks.join(';'));

            var values_html = document.getElementsByName('s_33_values');
            for (var i = 0; i < values_html.length; i++) {
                values.push(sanitizeRichTextForLegacyJoin(values_html[i].value))
            }

            formData.set('value', values.join(';'));

            formData.set('version', currentVersionR);
            formData.set('recordArcId', currentRecord.id);
            formData.set('id_public', 's33');

            save_step('s33', useSwal, formData, state);

            formData = new FormData();
            checks = [];
            values = [];

            values = document.getElementsByName('ra_s_geo');
            for (var i = 0; i < values.length; i++) {
                checks.push(values[i].value)
            }
            formData.set('value', checks.join(';'));

            formData.set('version', currentVersionR);
            formData.set('recordArcId', currentRecord.id);
            formData.set('id_public', 'geo');

            save_step('geo', useSwal, formData, state);

            formData = new FormData();
            checks = [];
            values = [];

            values = document.getElementsByName('s_33_2_checks');
            for (var i = 0; i < values.length; i++) {
                checks.push(values[i].value)
            }
            formData.set('check', checks.join(';'));

            formData.set('version', currentVersionR);
            formData.set('recordArcId', currentRecord.id);
            formData.set('id_public', 's33_2');

            save_step('s33_2', useSwal, formData, state);

            formData = new FormData();
            checks = [];
            values = [];

            checks_html = [];
            values_html = [];

            values_html = document.getElementsByName('blue_prints_values');
            for (var i = 0; i < values_html.length; i++) {
                values.push(document.getElementById('blue_prints_values_' + i).value)
            }
            formData.set('value', values.join(';'));

            checks_html = document.getElementsByName('blue_prints_checks');
            for (var i = 0; i < checks_html.length; i++) {
                checks.push(document.getElementById('blue_prints_checks_' + i).value)
            }
            formData.set('check', checks.join(';'));

            formData.set('version', currentVersionR);
            formData.set('recordArcId', currentRecord.id);
            formData.set('id_public', 'blue_prints');

            save_step('blue_prints', useSwal, formData, state);
        }

        let manage_ra_33_control = (state) => {
            formData = new FormData();

            const json = _GET_STEP_TYPE_JSON('arc_control');
            const control = getJSONFull(json);

            control.n_parking = document.getElementById('ra_control_data_0').value;
            control.m2_predio = document.getElementById('ra_control_data_1').value;
            control.main_use = document.getElementById('ra_control_data_2').value;
            control.n_sub = document.getElementById('ra_control_data_3').value;
            control.m2_brute = document.getElementById('ra_control_data_4').value;
            control.m2_net = document.getElementById('ra_control_data_5').value;
            control.m2_useful = document.getElementById('ra_control_data_6').value;
            control.m2_vis = document.getElementById('ra_control_data_7').value;
            control.m2_vip = document.getElementById('ra_control_data_8').value;
            control.m2_novis = document.getElementById('ra_control_data_9').value;
            control.m2_ind = document.getElementById('ra_control_data_10').value;
            control.m2_com = document.getElementById('ra_control_data_11').value;
            control.m2_dot = document.getElementById('ra_control_data_12').value;

            formData.set('json', JSONObjectParser(control));

            formData.set('version', currentVersionR);
            formData.set('recordArcId', currentRecord.id);
            formData.set('id_public', 'arc_control');

            save_step('arc_control', false, formData, state);


        }


        let save_step = (_id_public, useSwal, formData, state) => {
            if (state) setDynamicState(prev => ({...prev, [state]: 1}))
            var STEP = LOAD_STEP(_id_public);

            if (useSwal) swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            if (STEP.id) {
                RECORD_ARCSERVICE.update_step(STEP.id, formData)
                    .then(response => {
                        if (response.data === 'OK') {
                            if (useSwal) swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                            requestUpdateRecord(currentItem.id);
                            if (state) setDynamicState(prev => ({...prev, [state]: 2}))
                        } else {
                            if (useSwal) swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                            if (state) setDynamicState(prev => ({...prev, [state]: 3}))
                        }
                    })
                    .catch(e => {
                        console.log(e);
                        if (useSwal) swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                        if (state) setDynamicState(prev => ({...prev, [state]: 3}))
                    });
            }
            else {
                RECORD_ARCSERVICE.create_step(formData)
                    .then(response => {
                        if (response.data === 'OK') {
                            if (useSwal) swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                            requestUpdateRecord(currentItem.id);
                            if (state) setDynamicState(prev => ({...prev, [state]: 2}))
                        } else {
                            if (useSwal) swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                            if (state) setDynamicState(prev => ({...prev, [state]: 3}))
                        }
                    })
                    .catch(e => {
                        console.log(e);
                        if (useSwal) swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                        if (state) setDynamicState(prev => ({...prev, [state]: 3}))
                    });
            }
        }
        let save_blueprint_review = async (review) => {
            const step = LOAD_STEP('s33_blueprint_review');
            const document = _GET_BLUEPRINT_REVIEW_DOCUMENT();
            if (document.finalizedVersion === 2) {
                swalError({ title: 'REVISIÓN FINALIZADA', text: 'La versión 2 ya fue finalizada y no admite cambios.', icon: 'warning' });
                return;
            }
            const data = new FormData();
            data.set('json', JSON.stringify({ ...document, draft: review }));
            data.set('version', currentVersionR);
            data.set('recordArcId', currentRecord.id);
            data.set('id_public', 's33_blueprint_review');

            setBlueprintReviewSaving(true);
            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            try {
                const response = step.id
                    ? await RECORD_ARCSERVICE.update_step(step.id, data)
                    : await RECORD_ARCSERVICE.create_step(data);
                if (response.data !== 'OK') throw new Error('No fue posible guardar la evaluación de planos.');
                swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                requestUpdateRecord(currentItem.id);
                setBlueprintReviewOpen(false);
            } catch (error) {
                console.log(error);
                swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                throw error;
            } finally {
                setBlueprintReviewSaving(false);
            }
        }
        let finalize_blueprint_review = async (review) => {
            const document = _GET_BLUEPRINT_REVIEW_DOCUMENT();
            const nextVersion = document.snapshots.length + 1;
            if (nextVersion > 2 || document.finalizedVersion === 2) {
                swalError({ title: 'REVISIÓN FINALIZADA', text: 'La versión 2 ya fue finalizada y no admite cambios.', icon: 'warning' });
                return;
            }
            const confirmation = await swalConfirm({
                title: `¿FINALIZAR LA REVISIÓN DE LA VERSIÓN ${nextVersion}?`,
                text: nextVersion === 1
                    ? 'Podrá continuar editando la evaluación para registrar una versión corregida.'
                    : 'No podrá realizar más cambios posteriormente.',
                confirmButtonText: 'SÍ, FINALIZAR',
                cancelButtonText: 'NO',
            });
            if (!confirmation.isConfirmed) return;

            const data = new FormData();
            data.set('review', JSON.stringify(review));
            data.set('version', currentVersionR);
            data.set('recordArcId', currentRecord.id);
            setBlueprintReviewSaving(true);
            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            try {
                const response = await RECORD_ARCSERVICE.finalize_blueprint_review(data);
                if (response.data?.status !== 'OK') throw new Error(response.data?.message || 'No fue posible finalizar la revisión de planos.');
                swalSuccess({ title: swaMsg.publish_success_title, text: `La versión ${response.data.finalizedVersion} fue guardada en el histórico.`, footer: swaMsg.text_footer });
                requestUpdateRecord(currentItem.id);
                setBlueprintReviewOpen(false);
            } catch (error) {
                console.log(error);
                swalError({ title: swaMsg.generic_eror_title, text: error.response?.data?.message || error.message || swaMsg.generic_error_text, icon: 'warning' });
            } finally {
                setBlueprintReviewSaving(false);
            }
        }

        let save_fun_r = () => {
            function replaceAtIndex(_string, _index, _newValue) {
                if (_index > _string.length - 1) {
                    return _string
                }
                else {
                    return _string.substring(0, _index) + _newValue + _string.substring(_index + 1)
                }
            }

            var formData = new FormData();
            let _reivew = document.getElementById('fun_r_6003').value;

            let fun_r = splitValue(_FUN_R?.code, ',');
            let fun_rc = _FUN_R ? _FUN_R.review ?? "" : "";
            let print = fun_r.includes('6603');
            if (print) {
                let check_6003 = fun_rc.lastIndexOf('6603&');
                let review = replaceAtIndex(fun_rc, check_6003 + 5, _reivew);
                formData.set('review', review);
                manage_fun_r(false, formData);
            }
        }
        let manage_fun_r = (useMySwal, formData) => {
            if (useMySwal) {
                swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            }
            if (_FUN_R) {
                FUN_SERVICE.update_r(_FUN_R.id, formData)
                    .then(response => {
                        if (response.data === 'OK') {
                            if (useMySwal) {
                                swalSuccess({ title: swaMsg.publish_success_title, text: swaMsg.publish_success_text, footer: swaMsg.text_footer });
                            }
                            requestUpdate(currentItem.id);
                        } else {
                            if (useMySwal) {
                                swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                            }
                        }
                    })
                    .catch(e => {
                        console.log(e);
                        if (useMySwal) {
                            swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text, icon: 'warning' });
                        }
                    });
            }
        }
        return (
            <div className="record_arc_32 container">
                <div className="row">
                    <h3 >3.3.1 Antecedentes y Descripción del Proyecto a licencias</h3>
                    <RECORD_ARC_DESC
                        translation={translation} swaMsg={swaMsg} globals={globals}
                        currentItem={currentItem}
                        currentVersion={currentVersion}
                        currentRecord={currentRecord}
                        currentVersionR={currentVersionR}
                        requestUpdateRecord={requestUpdateRecord}
                        requestUpdate={requestUpdate}
                    />

                    <h3 className="my-3">3.3.2 Planos</h3>


                    <div className="form-check ms-5 mb-3">
                        <input className="form-check-input" type="checkbox" onChange={(e) => setNewBlueprint(e.target.checked)} />
                        <label className="form-check-label" htmlFor="flexCheckDefault">
                            Añadir nuevo Plano
                        </label>
                    </div>
                    {new_blueprint
                        ? <form id="form_ra_33_blueprint" onSubmit={new_ra_33_blueprint}>
                            {_COMPONENT_3()}
                            <div className="text-center">
                                <Button size="sm" className="my-3">
                                    <Icon name="share-square" size={16} /> AÑADIR PLANO
                                </Button>
                            </div>
                        </form>
                        : ""}
                    <ExpandableTableSection
                        id="record-arc-33-blueprints-table"
                        title="Planos"
                        itemCount={_GET_CHILD_33_AREAS_BLUEPRINTS().length}
                        openWhenPopulated={false}
                    >
                        {_COMPONENT_3_LIST()}
                    </ExpandableTableSection>
                    <div className="my-3 text-center">
                        <Button type="button" size="sm" onClick={_OPEN_BLUEPRINT_REVIEW}><Icon name="clipboard-list" size={16} className="me-1" />EVALUACIÓN</Button>
                        <Button type="button" size="sm" variant="outline" className="ms-2" onClick={() => { setBlueprintHistorySnapshot(null); setBlueprintHistoryOpen(true); }}><Icon name="history" size={16} className="me-1" />HISTÓRICO</Button>
                    </div>
                    <Modal
                        contentLabel="Evaluación de planos"
                        isOpen={blueprintReviewOpen}
                        onRequestClose={() => {}}
                        shouldCloseOnOverlayClick={false}
                        ariaHideApp={false}
                        className="max-w-none !left-[1rem] !right-auto !w-[calc(100vw-2rem)] !max-w-[calc(100vw-2rem)]"
                    >
                        <BlueprintReviewMatrix
                            blueprints={_GET_CHILD_33_AREAS_BLUEPRINTS()}
                            professionals={currentItem.fun_52s}
                            savedReview={_GET_BLUEPRINT_REVIEW()}
                            saving={blueprintReviewSaving}
                            finalizing={blueprintReviewSaving}
                            readOnly={_GET_BLUEPRINT_REVIEW_DOCUMENT().finalizedVersion === 2}
                            onSave={save_blueprint_review}
                            onFinalize={finalize_blueprint_review}
                            onClose={() => setBlueprintReviewOpen(false)}
                        />
                    </Modal>
                    <Modal contentLabel="Histórico de revisiones de planos" isOpen={blueprintHistoryOpen} onRequestClose={() => setBlueprintHistoryOpen(false)} ariaHideApp={false} className="!left-1/2 !top-1/2 !w-[calc(100vw-2rem)] !max-w-3xl !-translate-x-1/2 !-translate-y-1/2" style={{ content: { top: '50%', left: '50%', right: 'auto', bottom: 'auto', width: 'calc(100vw - 2rem)', maxWidth: '48rem', maxHeight: 'calc(100dvh - 2rem)' } }}>
                        {blueprintHistorySnapshot ? <div className="space-y-3"><Button type="button" size="sm" variant="outline" onClick={() => setBlueprintHistorySnapshot(null)}><Icon name="arrow-left" size={14} className="me-1" />VOLVER AL HISTÓRICO</Button><BlueprintReviewMatrix blueprints={blueprintHistorySnapshot.blueprints || []} professionals={currentItem.fun_52s} savedReview={blueprintHistorySnapshot.review || {}} readOnly onClose={() => setBlueprintHistoryOpen(false)} /></div> : <div className="space-y-3"><div className="flex items-center justify-between gap-3"><div><h3 className="mb-1 text-base font-semibold">Histórico de revisiones</h3><p className="mb-0 text-sm text-muted-foreground">Las versiones finalizadas no pueden modificarse.</p></div><Button type="button" size="sm" variant="outline" onClick={() => setBlueprintHistoryOpen(false)}><Icon name="times-circle" size={14} /></Button></div>{_GET_BLUEPRINT_REVIEW_DOCUMENT().snapshots.length ? _GET_BLUEPRINT_REVIEW_DOCUMENT().snapshots.map(snapshot => <div key={snapshot.number} className="flex items-center justify-between gap-3 rounded-md border border-border p-3"><div><strong>Versión {snapshot.number}</strong><p className="mb-0 text-xs text-muted-foreground">Finalizada: {new Date(snapshot.finalizedAt).toLocaleString()}</p></div><Button type="button" size="sm" variant="outline" onClick={() => setBlueprintHistorySnapshot(snapshot)}>VER RESULTADO</Button></div>) : <p className="mb-0 rounded-md border border-border p-3 text-sm text-muted-foreground">Aún no hay versiones finalizadas.</p>}<div className="flex justify-end"><Button type="button" size="sm" variant="outline" onClick={() => setBlueprintHistoryOpen(false)}>Cerrar</Button></div></div>}
                    </Modal>
                    {/* Editing a plano opens over the page (same layout as the history modal) instead of below the table. */}
                    <Modal contentLabel="Actualizar plano" isOpen={Boolean(edit_blueprint)} onRequestClose={() => setEditBlueprint(false)} ariaHideApp={false} className="!left-1/2 !top-1/2 !w-[calc(100vw-2rem)] !max-w-4xl !-translate-x-1/2 !-translate-y-1/2" style={{ content: { top: '50%', left: '50%', right: 'auto', bottom: 'auto', width: 'calc(100vw - 2rem)', maxWidth: '56rem', maxHeight: 'calc(100dvh - 2rem)' } }}>
                        {edit_blueprint ? <form id="form_ra_33_blueprint_edit" onSubmit={edit_ra_33_blueprint} className="space-y-3">
                            <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
                                <div>
                                    <h3 className="mb-0 text-base font-semibold">Actualizar plano</h3>
                                    <p className="mb-0 text-xs text-muted-foreground">Plano {edit_blueprint.id_public || edit_blueprint.code || ''}</p>
                                </div>
                                <Button type="button" size="sm" variant="ghost" onClick={() => setEditBlueprint(false)} aria-label="Cerrar"><Icon name="times-circle" size={16} /></Button>
                            </div>
                            {_COMPONENT_3('_edit')}
                            <div className="flex justify-end gap-2 border-t border-border pt-3">
                                <Button type="button" size="sm" variant="outline" onClick={() => setEditBlueprint(false)}>Cancelar</Button>
                                <Button type="submit" size="sm"><Icon name="share-square" size={16} className="me-1" />GUARDAR CAMBIOS</Button>
                            </div>
                        </form> : null}
                    </Modal>

                    <h3 className="my-3">3.3.3 Planos aportados</h3>
                    {_GET_CHILD_33_AREAS_BLUEPRINTS().length
                        ? <>{_COMPONENT_BLUEPRINTS_UNCATEGORIZED()}{_COMPONENT_BLUEPRINTS()}</>
                        : <p className="mb-0 text-sm text-muted-foreground">Sin planos ingresados.</p>}

                    <h3 className="my-3">3.3.4 Información de Areas</h3>
                    {_COMPONENT_AREAS()}

                    {/**
                     * 
                     * <h3 className="my-3">3.3.5 Áreas para liquidación</h3>
                    <EXP_AREAS_RECORD
                        translation={translation} swaMsg={swaMsg} globals={globals}
                        currentItem={currentItem}
                        currentVersion={currentVersion}
                    />
                     */}

                    <h3 className="my-3">3.3.5 Observaciones a la planimetria revisada. Formato de revisión e información de proyectos</h3>
                    {_COMPONENT_4()}
                    <hr className='my-2' />
                    {_COMPONENT_4_EXTRA_2()}

                    <h3 className="my-3">3.3.6 Información Geográfica de Coordenadas  {_SAVING_STATE(dynamicState.coord)}</h3>
                    {_COMPONENT_5_GEO()}

                    {/**
                     <h3 className="my-3">3.3.8 Control para Entidades (Planeación y Ministerio de vivienda) {_SAVING_STATE(dynamicState.pym)}</h3>
                    {_COMPONENT_CONTROL()}
                    */}

                    <h3 className="my-3">3.3.7 Observaciones generales de: Descripción de la actuación urbanística</h3>
                    {_COMPONENT_CORRECTIONS()}
                </div>
            </div >
        );
}

export default RECORD_ARC_33;
