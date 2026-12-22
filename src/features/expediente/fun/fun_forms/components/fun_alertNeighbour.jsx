import { useState, useEffect } from 'react';
import { Button } from '@/shared/ui/button';
import FUNService from '../../../api/fun.service'
import dayjs from 'dayjs';
import { formsParser1, _ADDRESS_SET_FULL } from '../../../../../shared/config/customClasses/typeParse';
import PQRS_Service from '../../../../pqrs/api/pqrs_main.service';
import { infoCud } from '../../../../../shared/config/jsons/vars';
import SubmitService from '../../../../ventanilla/api/submit.service'
import { _FUN_6_PARSER } from '../../../../../shared/config/customClasses/funCustomArrays';
import { Icon } from '@/shared/components/icon';
import { swalClose, swalError, swalLoading } from '@/shared/utils/swalAdapter';
import { downloadProtectedPdf } from '@/shared/utils/pdfDownload';
import { propertyAddress, propertyRegistration, propertyCadastral } from '@/shared/utils/propertyFields';

const normalizeNeighbourField = (value) => String(value ?? '');


function FUN_ALERT_NEIGHBOUR({ translation, swaMsg, globals, currentItem, currentVersion, vr, cubSelected, setVr }) {
        const [vrsRelated, setVrsRelated] = useState([]);

        const retrieveItem = () => {
            SubmitService.getIdRelated(currentItem.id_public).then(response => {
                setVrsRelated(Array.isArray(response.data) ? response.data : []);
            });
        };

        useEffect(() => {
            retrieveItem();
        }, []);

        // vr / cubSelected / setVr are optional: fun_alertn.js shares them with its form, the
        // generators registry (fun_docs and the documentary "Generar documentos" tab) does not.
        useEffect(() => {
            const select = document.getElementById("vr_selected");
            if (vr && select) select.value = vr;
        });

        // DATA GETTERS
        let _SET_CHILD_1 = () => {
            var _CHILD = currentItem.fun_1s;
            var _CURRENT_VERSION = currentVersion - 1;
            var _CHILD_VARS = {
                tipo: [],
                tramite: [],
                m_urb: [],
                m_sub: [],
                m_lic: [],
                description: "",
                usos: "",
            }
            if (_CHILD) {
                if (_CHILD[_CURRENT_VERSION] != null) {
                    _CHILD_VARS.tipo = _CHILD[_CURRENT_VERSION].tipo;
                    _CHILD_VARS.tramite = _CHILD[_CURRENT_VERSION].tramite;
                    _CHILD_VARS.m_urb = _CHILD[_CURRENT_VERSION].m_urb;
                    _CHILD_VARS.m_sub = _CHILD[_CURRENT_VERSION].m_sub;
                    _CHILD_VARS.m_lic = _CHILD[_CURRENT_VERSION].m_lic;
                    _CHILD_VARS.description = _CHILD[_CURRENT_VERSION].description;
                    _CHILD_VARS.usos = _CHILD[_CURRENT_VERSION].usos;
                }
            }
            return _CHILD_VARS;

        }
        let _SET_CHILD_2 = () => {
            var _CHILD = currentItem.fun_2;
            var _CHILD_VARS = {
                item_20: "",
                item_211: "",
                item_212: "",
                item_22: "",
                item_23: "",
                item_24: "",
                item_25: "",
                item_261: "",
                item_262: "",
                item_263: "",
                item_264: "",
                item_265: "",
                item_266: "",
            }
            if (_CHILD) {
                _CHILD_VARS.item_20 = _CHILD.id;
                _CHILD_VARS.item_211 = propertyAddress(_CHILD);
                _CHILD_VARS.item_212 = _CHILD.direccion_ant;
                _CHILD_VARS.item_22 = propertyRegistration(_CHILD);
                _CHILD_VARS.item_23 = propertyCadastral(_CHILD);
                _CHILD_VARS.item_24 = _CHILD.suelo; // PARSER
                _CHILD_VARS.item_25 = _CHILD.lote_pla;// PARSER

                _CHILD_VARS.item_261 = _CHILD.barrio;
                _CHILD_VARS.item_262 = _CHILD.vereda;
                _CHILD_VARS.item_263 = _CHILD.comuna;
                _CHILD_VARS.item_264 = _CHILD.sector;
                _CHILD_VARS.item_265 = _CHILD.corregimiento;
                _CHILD_VARS.item_266 = _CHILD.lote;
                _CHILD_VARS.item_267 = _CHILD.estrato;
                _CHILD_VARS.item_268 = _CHILD.manzana;
            }
            return _CHILD_VARS;
        }
        let _SET_CHILD_3 = () => {
            var _CHILD = currentItem.fun_3s;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }
        let _GET_CLOCK = () => {
            var _CHILD = currentItem.fun_clocks;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }
        let _GET_CLOCK_STATE = (_state) => {
            var _CLOCK = _GET_CLOCK();
            if (_state == null) return false;
            for (var i = 0; i < _CLOCK.length; i++) {
                if (_CLOCK[i].state == _state) return _CLOCK[i];
            }
            return false;
        }
        // DATA CONVERTERS
        let _CHILD_3_SELECT = () => {
            let _LIST = _SET_CHILD_3();
            let _COMPONENT = [];
            for (var i = 0; i < _LIST.length; i++) {
                _COMPONENT.push(<option key={i} value={i}>{_LIST[i].direccion_2}</option>)
            }
            return <>{_COMPONENT}</>
        }
        let _SET_CHILD_51 = () => {
            var _CHILD = currentItem.fun_51s;
            var _LIST = [];
            if (_CHILD) {
                _LIST = _CHILD;
            }
            return _LIST;
        }
        let _CHILD_3_ADDRESSES = () => {
            let _LIST = _SET_CHILD_3();
            let _ADDRESSES = [];
            for (var i = 0; i < _LIST.length; i++) {
                _ADDRESSES.push(_LIST[i].direccion_2)
            }
            return _ADDRESSES.join();
        }
        let _CHILD_51_OWNERS = () => {
            let _LIST = _SET_CHILD_51();
            let _OWNERS = [];
            for (var i = 0; i < _LIST.length; i++) {
                _OWNERS.push(_LIST[i].name + " " + _LIST[i].surname)
            }
            return _OWNERS.join();
        }
        let _GET_CHILD_3_IDCUB = (_id) => {
            let _CHILDREN = _SET_CHILD_3();
            let _CHILD = _CHILDREN[_id];
            if (!_CHILD) document.getElementById('gen_alert_id_cub').value = ""
            document.getElementById('gen_alert_id_cub').value = _CHILD.id_cub
        }
        let _GET_CHILD_3_IDCUB_DEFAULT = () => {
            let _CHILDREN = _SET_CHILD_3();
            let _CHILD = _CHILDREN[0];
            if (!_CHILD) return ""
            return _CHILD.id_cub
        }
        // COMPONENT JSX
        let _GENDOC_COMPONENT = () => {
            var _CHILD_1 = _SET_CHILD_1();
            var _CHILD_2 = _SET_CHILD_2();

            return <>
                <div className="row mb-3">
                    <div className="col">
                        <label>2.1.1. Fecha de documento</label>
                        <input type="date" className="form-control" max='2100-01-01' id="gen_alert_date" required
                            defaultValue={dayjs().format('YYYY-MM-DD')} />
                    </div>
                    <div className="col">
                        <label>2.1.2 Fecha de Pago</label>
                        <div className="input-group my-1">
                            <input type="date" className="form-control" max='2100-01-01' id="gen_pay_date"
                                defaultValue={_GET_CLOCK_STATE(3).date_start} />
                        </div>
                    </div>
                    <div className="col">
                        <label>2.1.3 Consecutivo de Salida</label>
                        <div className="input-group my-1">
                            <input type="text" className="form-control" id="gen_alert_id_cub"
                                defaultValue={_GET_CHILD_3_IDCUB_DEFAULT() || cubSelected || ""} />
                        </div>
                    </div>
                    <div></div>
                    <div className="col">
                        <label>2.1.4 Consecutivo Radicado</label>
                        <div className="input-group my-1">
                            <input type="text" className="form-control" id="gen_alert_id_public" disabled
                                defaultValue={currentItem.id_public} />
                        </div>
                    </div>
                    <div className="col ms-auto" >
                        <label className="mt-1">2.1.3 {infoCud.serials.start}</label>
                        <div className="input-group ">
                            <select className="form-select" id="vr_selected" defaultValue={vr || ""} onChange={(e) => { if (typeof setVr === 'function') setVr(e.target.value); }}>
                                <option value=''>Seleccione una opción</option>
                                {vrsRelated.map((value, key) => (
                                    <option key={value.id} value={value.id_public}>
                                        {value.id_public}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>
                </div>
                <div className="row mb-3">
                    <div className="col-6">
                        <label>2.1.5 Dirección</label>
                        <div className="input-group">
                            <input type="text" className="form-control" id="gen_alert_address"
                                defaultValue={_CHILD_2.item_211} />
                            <button className='inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-sm font-medium hover:bg-accent transition-colors' type='button' onClick={() => _ADDRESS_SET_FULL("gen_alert_address", _CHILD_2)}>DIRECCIÓN COMPLETA</button>
                        </div>
                    </div>
                    <div className="col-6">
                        <label>2.1.6 Ciudad</label>
                        <input type="text" className="form-control" id="gen_alert_city"
                            defaultValue={infoCud.city} />
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-4">
                        <label>2.1.7 Número Predial/Catastral</label>
                        <input type="text" className="form-control" id="gen_alert_predial"
                            defaultValue={normalizeNeighbourField(_CHILD_2.item_23).replaceAll('-', '')} />
                    </div>
                    <div className="col-4">
                        <label>2.1.8 Número de Matricula</label>
                        <input type="text" className="form-control" id="gen_alert_matricula"
                            defaultValue={normalizeNeighbourField(_CHILD_2.item_22).replaceAll('-', ' ')} />
                    </div>
                    <div className="col-4">
                        <label>2.1.9 Propietario Predio</label>
                        <input type="text" className="form-control" id="gen_alert_owner"
                            defaultValue={_CHILD_51_OWNERS()} />
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>2.1.10 Descripción del Proyecto</label>
                        <textarea rows="3" className="form-control" id="gen_alert_description"
                            defaultValue={_CHILD_1.description}
                        />
                    </div>
                    <div className="col-6">
                        <label>2.1.11 Tipo de Solicitud</label>
                        <textarea rows="3" className="form-control" id="gen_alert_type"
                            defaultValue={formsParser1(_CHILD_1)} />
                    </div>
                </div>

                <div className="row mb-3">
                    <div className="col-6">
                        <label>2.1.12 Vecino Colindante</label>
                        <select className="form-select" required id="gen_alert_address_n"
                            onChange={(e) => _GET_CHILD_3_IDCUB(e.target.value)}>
                            {_CHILD_3_SELECT()}
                        </select>
                    </div>
                    <div className="col-6">
                        <br />
                        <div className="form-check">
                            <input className="form-check-input" type="checkbox" value="" id="digital_firm" />
                            <label className="form-check-label" htmlFor="digital_firm">
                                Usar firma digital
                            </label>
                        </div>
                    </div>
                </div>
                <div className="row text-center">
                    <div className="col-4">
                        <Button variant="destructive" size="sm" className="my-3" onClick={() => gen_doc_nconfirm(false)}><Icon name="file-download" size={16} /> GENERAR CARTA</Button>
                    </div>
                    <div className="col-4">
                        <Button variant="destructive" size="sm" className="my-3" onClick={() => gen_doc_nconfirm(true)}><Icon name="file-download" size={16} /> GENERAR CARTA Y LISTA</Button>
                    </div>
                    <div className="col-4">
                        <Button variant="destructive" size="sm" className="my-3" onClick={() => gen_doc_npublish()}><Icon name="file-download" size={16} /> GENERAR PUBLICACIÓN</Button>
                    </div>
                </div>
            </>
        }

        // FUNCTIONS & APIS
        let gen_doc_nconfirm = (_AIM) => {
            let address_i = document.getElementById("gen_alert_address_n").value;
            if (!address_i) return swalError({ title: 'NO HAY VECINO SELECCIONADO', text: 'Para poder generar el documento de citación a vecinos se debe seleccionar un vecino de la lista 2.1.10' });
            let formData = new FormData();
            let date = document.getElementById("gen_alert_date").value;
            formData.set('date', date);
            let pay_date = document.getElementById("gen_pay_date").value;
            formData.set('pay_date', pay_date);
            let id_cub = document.getElementById("gen_alert_id_cub").value;
            formData.set('id_cub', id_cub);
            let id_public = document.getElementById("gen_alert_id_public").value;
            formData.set('id_public', id_public);
            let owner = document.getElementById("gen_alert_owner").value;
            formData.set('owner', owner);
            let description = document.getElementById("gen_alert_description").value;
            formData.set('description', description);
            let address = document.getElementById("gen_alert_address").value;
            formData.set('address', address);
            let city = document.getElementById("gen_alert_city").value;
            formData.set('city', city);
            let predial = document.getElementById("gen_alert_predial").value;
            formData.set('predial', predial);
            let matricula = document.getElementById("gen_alert_matricula").value;
            formData.set('matricula', matricula);
            let type = document.getElementById("gen_alert_type").value;
            formData.set('type', type);
            address_i = document.getElementById("gen_alert_address_n").value;
            let address_n = _SET_CHILD_3()[address_i].direccion_2;
            formData.set('address_n', address_n);

             let usos = _FUN_6_PARSER(_SET_CHILD_1().usos, true)
            formData.set('usos', usos);

            formData.set('neighbour', _SET_CHILD_2().item_261);

            formData.set('address_multiple', _CHILD_3_ADDRESSES());
            formData.set('address_multiple_cubs', _SET_CHILD_3().map(c3 => c3.id_cub).join(','));

            let digital_firm = document.getElementById("digital_firm").checked;
            formData.set('digital_firm', digital_firm);

            formData.set('list', _AIM);
            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            FUNService.gen_doc_nconfirm(formData)
                .then(response => {
                    if (response.data === 'OK') {
                        swalClose();
                        const filename = `Confirmacion_Vecino_${currentItem.id_public}.pdf`;
                        return downloadProtectedPdf(`/pdf/nconfirm/${encodeURIComponent(filename)}`, filename);
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                });
        }

        let gen_doc_npublish = () => {
            let formData = new FormData();
            let date = document.getElementById("gen_alert_date").value;
            formData.set('date', date);
            let pay_date = document.getElementById("gen_pay_date").value;
            formData.set('pay_date', pay_date);
            let id_public = document.getElementById("gen_alert_id_public").value;
            formData.set('id_public', id_public);
            let id_cub = document.getElementById("gen_alert_id_cub").value;
            formData.set('id_cub', id_cub);
            let owner = document.getElementById("gen_alert_owner").value;
            formData.set('owner', owner);
            let description = document.getElementById("gen_alert_description").value;
            formData.set('description', description);
            let address = document.getElementById("gen_alert_address").value;
            formData.set('address', address);
            let city = document.getElementById("gen_alert_city").value;
            formData.set('city', city);
            let predial = document.getElementById("gen_alert_predial").value;
            formData.set('predial', predial);
            let matricula = document.getElementById("gen_alert_matricula").value;
            formData.set('matricula', matricula);
            let type = document.getElementById("gen_alert_type").value;
            formData.set('type', type);
              let usos = _FUN_6_PARSER(_SET_CHILD_1().usos, true)
            formData.set('usos', usos);

            formData.set('neighbour', _SET_CHILD_2().item_261);

            swalLoading({ title: swaMsg.title_wait, text: swaMsg.text_wait });
            FUNService.gen_doc_npublish(formData)
                .then(response => {
                    if (response.data === 'OK') {
                        swalClose();
                        const filename = `Confirmacion_Vecino_${currentItem.id_public}.pdf`;
                        return downloadProtectedPdf(`/pdf/nconfirm/${encodeURIComponent(filename)}`, filename);
                    } else {
                        swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                    }
                })
                .catch(e => {
                    console.log(e);
                    swalError({ title: swaMsg.generic_eror_title, text: swaMsg.generic_error_text });
                });
        }
        return (
            <div>
                {_GENDOC_COMPONENT()}
            </div>
        );
}

export default FUN_ALERT_NEIGHBOUR;
