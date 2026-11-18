import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import { LegacyModal as Modal } from '@/shared/components/legacy-modal';
import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import { ELIGIBILITY_MODE, fetchPostgraduateEligibility } from '../../api/registryPostgraduateEligibility';
import ProfessionalVerificationGrid from './ProfessionalVerificationGrid';
import { registryAutofillApplies, registryCertificateFor } from './registryValidityAutofill';
import { ownPostgraduateApplies, postgraduateAutomaticApplies, postgraduateStateOf } from './registryPostgraduateAutofill';
import { readSpecificExperience } from '@/shared/utils/specificExperience';

// The server's own message when it sends one (a 400 explaining what it refused, for instance); else the generic text.
const serverMessage = (e, fallback) => {
    const message = e?.response?.data?.message;
    return typeof message === 'string' && message.trim() ? message : fallback;
};

const DOCUMENTS = ['Cédula', 'Matrícula', 'Certificado matricula', 'Hoja de vida', 'Postgrado', 'Certificados'];
// POSTGRADO (postgraduate_applicable) is not here: it is automatic and read only, and this grid sends it only to a
// server without the feature (ELIGIBILITY_MODE.LEGACY), where it keeps the old editable select.
const TOGGLE_FIELDS = ['signature_original_fun', 'signature_original_plans', 'signature_matches_plans', 'registration_validity'];
const POSTGRADUATE_FIELD = 'postgraduate_applicable';
const CERTIFICATE_STATUS_FIELD = 'registration_certificate_status';
const CERTIFICATE_STATUSES = ['HABILITADO', 'INHABILITADO'];
// Fields shown but not editable here (corrected in Actualizar): gray, not focusable, inert to clicks.
const READ_ONLY_INPUT = 'form-control bg-muted text-muted-foreground pointer-events-none select-none';

// The "Editar profesional" form: only these fields. Actúa en calidad de (5.2.5) is shown read only and never sent.
const EMPTY_FORM = {
    name: '', surname: '', role: '', registration: '', registration_date: '', registration_certificate_id: '',
    registration_certificate_date: '', years: '', months: '',
};

// Today in the user's local zone (not UTC: after 19:00 in Colombia UTC is already tomorrow).
const localTodayIso = () => new Date().toLocaleDateString('en-CA');
const filled = value => String(value ?? '').trim() !== '';
// 5.2.6 matrícula and 5.2.7 its date are read only here once both are stored; with either missing, both can be typed.
export const registrationLocked = professional => filled(professional?.registration) && filled(professional?.registration_date);

const isTrue = value => value === true || value === 1 || value === '1' || value === 'true';
const isActive = value => value !== false && value !== 0 && value !== '0';
const overrideKey = (id, field) => `${id}::${field}`;
const normalizeField = (field, raw) => {
    if (TOGGLE_FIELDS.includes(field) || field === POSTGRADUATE_FIELD) return isTrue(raw);
    if (field === CERTIFICATE_STATUS_FIELD) return CERTIFICATE_STATUSES.includes(raw) ? raw : '';
    return Math.trunc(Number(raw || 0));
};
// The note shown while a save would send a certificate's ESTADO back to Pendiente (the server resets it when the
// certificate changes and no status is chosen).
export const CERTIFICATE_STATUS_RESET_NOTE = 'Al guardar, el ESTADO del certificado volverá a Pendiente.';
// The certificate a stored row holds, as the edit form compares it.
const storedCertificate = professional => ({
    id: String(professional?.registration_certificate_id || '').trim(),
    date: String(professional?.registration_certificate_date || '').slice(0, 10),
    status: CERTIFICATE_STATUSES.includes(professional?.registration_certificate_status) ? professional.registration_certificate_status : '',
});
const documentIds = value => {
    const ids = String(value || '').split(',').slice(0, DOCUMENTS.length);
    return [...ids, ...Array(Math.max(0, DOCUMENTS.length - ids.length)).fill('')];
};

// 5.2.9 stored in months (fun_52s.expirience, what ACREDITADA shows), as the years and months the form edits: 30 -> 2 / 6.
const storedMonths = professional => {
    const raw = professional?.expirience;
    if (raw === undefined || raw === null || String(raw).trim() === '') return null;
    const months = Number(raw);
    return Number.isInteger(months) && months >= 0 ? months : null;
};
const yearsMonthsOf = months => (months === null ? { years: '', months: '' } : { years: String(Math.trunc(months / 12)), months: String(months % 12) });

// The values the edit form opens with: the row's own, with the experience as years and months.
function formFromProfessional(professional) {
    return {
        name: professional?.name || '',
        surname: professional?.surname || '',
        role: professional?.role || '',
        registration: professional?.registration || '',
        registration_date: String(professional?.registration_date || '').slice(0, 10),
        registration_certificate_id: professional?.registration_certificate_id || '',
        registration_certificate_date: String(professional?.registration_certificate_date || '').slice(0, 10),
        ...yearsMonthsOf(storedMonths(professional)),
    };
}

export default function ProfessionalDataGrid({ currentItem, currentVersion, requestUpdate, quickModalStyle, viewModel }) {
    const sharedSection = viewModel?.sections?.find(section => section.id === 'professionals');
    const professionals = Array.isArray(sharedSection?.rows) ? sharedSection.rows : (Array.isArray(currentItem?.fun_52s) ? currentItem.fun_52s : []);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    // The row's own certificate and ESTADO when the edit form opened.
    const [formOrigin, setFormOrigin] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [inlineSavingIds, setInlineSavingIds] = useState(() => new Set());
    const [inlineOverrides, setInlineOverrides] = useState({});
    const [inlineError, setInlineError] = useState('');

    // Reconciliación: descarta el valor local en cuanto la prop lo confirma.
    useEffect(() => {
        const entries = Object.entries(inlineOverrides);
        if (!entries.length) return;
        const remaining = {};
        entries.forEach(([key, entry]) => {
            const [id, field] = key.split('::');
            const professional = professionals.find(item => String(item.id) === id);
            if (professional && normalizeField(field, professional[field]) === entry.value) return;
            remaining[key] = entry;
        });
        if (Object.keys(remaining).length !== entries.length) setInlineOverrides(remaining);
    }, [professionals, inlineOverrides]);

    const fieldValue = (professional, field) => {
        const entry = inlineOverrides[overrideKey(professional.id, field)];
        if (entry) return entry.value;
        if (field === POSTGRADUATE_FIELD) return ownPostgraduateApplies(professional);
        return normalizeField(field, professional[field]);
    };

    const legalFilingDate = useMemo(() => {
        const clocks = Array.isArray(currentItem?.fun_clocks) ? currentItem.fun_clocks : [];
        const legalClock = clocks.find(clock => String(clock.state) === '5' && (currentVersion === undefined || currentVersion === null || String(clock.version) === String(currentVersion)));
        return legalClock?.date_start || null;
    }, [currentItem?.fun_clocks, currentVersion]);
    // BD PROFESIONALES autofill of the validity certificate (expedientes radicated since the policy date only): one
    // request per expediente with every FUN 5.2 id; any failure leaves the map empty and the grid as it always was.
    // Nothing is written on view.
    const [registryCertificates, setRegistryCertificates] = useState({});
    const autofillApplies = registryAutofillApplies(currentItem?.date);
    const fun52IdsKey = professionals.map(professional => professional?.id).filter(Boolean).join(',');
    useEffect(() => {
        setRegistryCertificates({});
        if (!autofillApplies || !fun52IdsKey) return undefined;
        const controller = new AbortController();
        fetchLatestValidityCertificates(fun52IdsKey.split(','), { signal: controller.signal }).then(certificates => {
            if (!controller.signal.aborted) setRegistryCertificates(certificates);
        });
        return () => controller.abort();
    }, [autofillApplies, fun52IdsKey]);
    // POSTGRADO is automatic and read only (registryPostgraduateAutofill): expedientes in process show the BD
    // PROFESIONALES judgment. The registry is asked for every expediente, closed ones included, only to learn whether
    // the server has the feature (a 404 keeps the legacy editable select); closed ones always show their stored value. It is
    // asked again after the edit form saves (a role or identity change) and when the window regains focus.
    const [registryPostgraduates, setRegistryPostgraduates] = useState(undefined);
    const [eligibilityRound, setEligibilityRound] = useState(0);
    useEffect(() => {
        const refetch = () => setEligibilityRound(round => round + 1);
        window.addEventListener('focus', refetch);
        return () => window.removeEventListener('focus', refetch);
    }, []);
    useEffect(() => {
        if (!fun52IdsKey) return undefined;
        const controller = new AbortController();
        fetchPostgraduateEligibility(fun52IdsKey.split(','), { signal: controller.signal }).then(answer => {
            if (!controller.signal.aborted) setRegistryPostgraduates(answer);
        });
        return () => controller.abort();
    }, [fun52IdsKey, eligibilityRound]);
    const legacyPostgraduate = registryPostgraduates?.mode === ELIGIBILITY_MODE.LEGACY;
    const postgraduateAutomatic = postgraduateAutomaticApplies(currentItem?.state);
    const postgraduateStateFor = professional => postgraduateStateOf(professional, { automatic: postgraduateAutomatic, registry: registryPostgraduates });
    // The registry certificate a row shows in place of its own empty ID and date. Saving ESTADO or the edit form makes
    // it the row's own; the other inline selects leave the row's certificate untouched.
    const shownRegistryCertificate = professional => registryCertificateFor(professional, registryCertificates);
    const openForm = professional => {
        if (!professional?.id) return;
        const registryCertificate = shownRegistryCertificate(professional);
        setEditing(professional);
        setFormOrigin(storedCertificate(professional));
        setForm({
            ...formFromProfessional(professional),
            ...(registryCertificate ? { registration_certificate_id: registryCertificate.code, registration_certificate_date: registryCertificate.issueDate } : {}),
        });
        setError('');
    };
    const closeForm = () => {
        if (saving) return;
        setEditing(null);
    };
    // A changed certificate: ESTADO is never sent from this form, so the server sets it back to Pendiente.
    const certificateChanged = Boolean(formOrigin) && (form.registration_certificate_id.trim() !== formOrigin.id
        || form.registration_certificate_date !== formOrigin.date);
    const statusWillReset = certificateChanged && Boolean(formOrigin?.status);
    const updateForm = (field, value) => setForm(previous => ({ ...previous, [field]: value }));

    // Only the editable fields that changed: the certificate (ID and date together) and 5.2.9, saved as FUN 5.2.9 in
    // Actualizar saves it (months, flagged as specific; cleared, it stops counting as specific). Name, surname and role
    // are shown read only (they are corrected in Actualizar) and never sent, nor is anything else of the row (identity,
    // contact, POSTGRADO, ESTADO...). Returns { data } or { problem }.
    const changedFields = () => {
        const data = new FormData();
        if (!registrationLocked(editing)) {
            const registration = form.registration.trim();
            if (registration !== String(editing.registration || '').trim()) data.set('registration', registration);
            if (form.registration_date && form.registration_date > localTodayIso()) {
                return { problem: 'La fecha de expedición de la matrícula no puede ser futura.' };
            }
            if (form.registration_date !== String(editing.registration_date || '').slice(0, 10)) {
                data.set('registration_date', form.registration_date);
            }
        }
        if (certificateChanged) {
            data.set('registration_certificate_id', form.registration_certificate_id.trim());
            data.set('registration_certificate_date', form.registration_certificate_date);
        }
        const read = readSpecificExperience(form.years, form.months, form.registration_date || null);
        if (read.problem) return { problem: read.problem };
        const stored = storedMonths(editing);
        if (!read.empty && read.months !== stored) {
            data.set('expirience', String(read.months));
            data.set('expirience_specific', 'true');
        } else if (read.empty && stored !== null && isTrue(editing.expirience_specific)) {
            data.set('expirience_specific', 'false');
        }
        return { data };
    };

    const save = async event => {
        event.preventDefault();
        if (!currentItem?.id || !editing?.id) {
            setError('No fue posible identificar el profesional que se está editando.');
            return;
        }
        const { data, problem } = changedFields();
        if (problem) {
            setError(problem);
            return;
        }
        if (![...data.keys()].length) {
            setEditing(null);
            return;
        }
        setSaving(true);
        setError('');
        try {
            const response = await FUNService.update_52(editing.id, data);
            if (response.data !== 'OK') throw new Error();
            await requestUpdate?.(currentItem.id);
            setEligibilityRound(round => round + 1);
            setEditing(null);
        } catch (e) {
            setError(serverMessage(e, 'No fue posible guardar el profesional. Verifique los datos e intente nuevamente.'));
        } finally {
            setSaving(false);
        }
    };

    const persistField = async (professional, field, value) => {
        if (!professional?.id || !currentItem?.id) return;
        if (fieldValue(professional, field) === value) return;
        const key = overrideKey(professional.id, field);
        const resolved = target => target === field ? value : fieldValue(professional, target);
        const registryCertificate = field === CERTIFICATE_STATUS_FIELD ? shownRegistryCertificate(professional) : null;

        const data = new FormData();
        data.set('name', professional.name || '');
        data.set('surname', professional.surname || '');
        data.set('id_number', professional.id_number || '');
        data.set('number', professional.number || '');
        data.set('email', professional.email || '');
        data.set('role', professional.role || '');
        data.set('registration', professional.registration || '');
        data.set('registration_date', String(professional.registration_date || '').slice(0, 10));
        data.set('registration_validity', resolved('registration_validity') ? '1' : '0');
        data.set('registration_certificate_id', registryCertificate ? registryCertificate.code : professional.registration_certificate_id || '');
        data.set('registration_certificate_date', registryCertificate ? registryCertificate.issueDate : String(professional.registration_certificate_date || '').slice(0, 10));
        data.set(CERTIFICATE_STATUS_FIELD, resolved(CERTIFICATE_STATUS_FIELD));
        data.set('expirience', String(professional.expirience || 0));
        data.set('required_experience', String(professional.required_experience || 0));
        data.set('postgraduate', String(professional.postgraduate || 0));
        if (legacyPostgraduate) data.set(POSTGRADUATE_FIELD, resolved(POSTGRADUATE_FIELD) ? '1' : '0');
        data.set('sanction', isTrue(professional.sanction) ? '1' : '0');
        data.set('supervision', professional.supervision || '');
        data.set('signature_original_fun', resolved('signature_original_fun') ? '1' : '0');
        data.set('signature_original_plans', resolved('signature_original_plans') ? '1' : '0');
        data.set('signature_matches_plans', resolved('signature_matches_plans') ? '1' : '0');
        data.set('active', isActive(professional.active) ? '1' : '0');
        data.set('docs', documentIds(professional.docs).join(','));

        setInlineError('');
        setInlineOverrides(previous => ({ ...previous, [key]: { value, confirmed: false } }));
        setInlineSavingIds(previous => new Set(previous).add(professional.id));
        try {
            const response = await FUNService.update_52(professional.id, data);
            if (response.data !== 'OK') throw new Error();
            const refreshedItem = await requestUpdate?.(currentItem.id);
            const refreshedProfessional = Array.isArray(refreshedItem?.fun_52s)
                ? refreshedItem.fun_52s.find(item => String(item.id) === String(professional.id))
                : null;
            setInlineOverrides(previous => {
                const next = { ...previous };
                delete next[key];
                return next;
            });
            if (!refreshedProfessional) {
                setInlineError('No fue posible confirmar el cambio después de guardarlo. Actualice el expediente e intente nuevamente.');
                return;
            }
            if (normalizeField(field, refreshedProfessional[field]) !== value) {
                setInlineError('El servidor aceptó el cambio pero devolvió el valor anterior. Verifique que el backend acepte y guarde los campos de verificación profesional.');
            }
        } catch {
            setInlineOverrides(previous => {
                const next = { ...previous };
                delete next[key];
                return next;
            });
            setInlineError('No fue posible actualizar el dato. Intente nuevamente.');
        } finally {
            setInlineSavingIds(previous => {
                const next = new Set(previous);
                next.delete(professional.id);
                return next;
            });
        }
    };

    const renderToggleSelect = (professional, field, label) => {
        const checked = fieldValue(professional, field);
        const savingInline = inlineSavingIds.has(professional.id);
        return (
            <div className="relative inline-flex items-center">
                <select
                    aria-label={`${label} — ${professional.name || 'profesional'}`}
                    title={`${label}: ${checked ? 'Sí' : 'No'}`}
                    className={`h-7 w-auto cursor-pointer appearance-none rounded-md border border-border bg-background ps-2 pe-6 text-left text-[11px] font-semibold leading-none focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-wait disabled:opacity-60 ${checked ? 'text-emerald-700' : 'text-destructive'}`}
                    value={checked ? '1' : '0'}
                    disabled={savingInline}
                    aria-busy={savingInline}
                    onMouseDown={event => event.stopPropagation()}
                    onClick={event => event.stopPropagation()}
                    onKeyDown={event => event.stopPropagation()}
                    onChange={event => persistField(professional, field, event.target.value === '1')}
                >
                    <option value="0">No</option>
                    <option value="1">Sí</option>
                </select>
                <span aria-hidden="true" className="pointer-events-none absolute right-2 text-[9px] leading-none text-muted-foreground">▾</span>
            </div>
        );
    };

    // Only for a server without the automatic POSTGRADO: the old editable select, saved at once like the other toggles.
    const renderLegacyPostgraduateSelect = professional => {
        const applies = fieldValue(professional, POSTGRADUATE_FIELD);
        const savingInline = inlineSavingIds.has(professional.id);
        return <div className="relative inline-flex items-center">
            <select
                aria-label={`Postgrado — ${professional.name || 'profesional'}`}
                title={`Postgrado: ${applies ? 'APLICA' : 'NO APLICA'}`}
                className={`h-7 w-auto cursor-pointer appearance-none rounded-md border border-border bg-background ps-2 pe-6 text-left text-[11px] font-semibold leading-none focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-wait disabled:opacity-60 ${applies ? 'text-emerald-700' : 'text-muted-foreground'}`}
                value={applies ? '1' : '0'}
                disabled={savingInline}
                aria-busy={savingInline}
                onMouseDown={event => event.stopPropagation()}
                onClick={event => event.stopPropagation()}
                onKeyDown={event => event.stopPropagation()}
                onChange={event => persistField(professional, POSTGRADUATE_FIELD, event.target.value === '1')}
            >
                <option value="0">NO APLICA</option>
                <option value="1">APLICA</option>
            </select>
            <span aria-hidden="true" className="pointer-events-none absolute right-2 text-[9px] leading-none text-muted-foreground">▾</span>
        </div>;
    };

    const renderCertificateStatusSelect = professional => {
        const status = fieldValue(professional, CERTIFICATE_STATUS_FIELD);
        const savingInline = inlineSavingIds.has(professional.id);
        return <div className="relative inline-flex items-center">
            <select
                aria-label={`Estado certificado — ${professional.name || 'profesional'}`}
                title={`Estado certificado: ${status || 'Pendiente'}`}
                className={`h-7 w-auto cursor-pointer appearance-none rounded-md border border-border bg-background ps-2 pe-6 text-left text-[11px] font-semibold leading-none focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-wait disabled:opacity-60 ${status === 'HABILITADO' ? 'text-emerald-700' : status === 'INHABILITADO' ? 'text-destructive' : 'text-muted-foreground'}`}
                value={status}
                disabled={savingInline}
                aria-busy={savingInline}
                onMouseDown={event => event.stopPropagation()}
                onClick={event => event.stopPropagation()}
                onKeyDown={event => event.stopPropagation()}
                onChange={event => persistField(professional, CERTIFICATE_STATUS_FIELD, event.target.value)}
            >
                <option value="" disabled>Pendiente</option>
                {CERTIFICATE_STATUSES.map(option => <option key={option} value={option}>{option}</option>)}
            </select>
            <span aria-hidden="true" className="pointer-events-none absolute right-2 text-[9px] leading-none text-muted-foreground">▾</span>
        </div>;
    };


    return <section className="mt-3 rounded-lg border border-border bg-card p-3" aria-label="Tabla de profesionales responsables">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
                <h3 className="mb-1 text-sm font-semibold">5.2. Profesionales responsables</h3>
                <p className="mb-0 text-xs text-muted-foreground">Información consolidada para consulta y actualización.</p>
            </div>
        </div>
        {inlineError ? <p className="mb-2 text-xs text-destructive" role="alert">{inlineError}</p> : null}
        <ProfessionalVerificationGrid
            professionals={professionals}
            legalFilingDate={legalFilingDate}
            registryCertificates={registryCertificates}
            postgraduateStateFor={postgraduateStateFor}
            renderPostgraduate={legacyPostgraduate ? renderLegacyPostgraduateSelect : undefined}
            onEdit={openForm}
            renderCertificateStatus={renderCertificateStatusSelect}
            renderSignatureOriginal={professional => renderToggleSelect(professional, 'signature_original_fun', 'FUN')}
            renderSignaturePlans={professional => renderToggleSelect(professional, 'signature_original_plans', 'PLANOS')}
            renderSignatureMatches={professional => renderToggleSelect(professional, 'signature_matches_plans', 'COINCIDE')}
        />

        <Modal contentLabel="Editar profesional" isOpen={Boolean(editing)} onRequestClose={closeForm} ariaHideApp={false} style={quickModalStyle}>
            <form className="px-3 pt-3" onSubmit={save} aria-label="Editar profesional">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-border pb-2">
                    <h2 className="mb-0 text-base font-semibold">Editar profesional</h2>
                    <Button type="button" variant="ghost" size="sm" onClick={closeForm} disabled={saving} aria-label="Cerrar formulario"><Icon name="times-circle" size={16} /></Button>
                </div>
                {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}
                <div className="row g-2">
                    <div className="col-md-6"><label className="form-label small mb-1" htmlFor="professional-name">Nombre</label><input id="professional-name" className={READ_ONLY_INPUT} value={form.name} readOnly tabIndex={-1} aria-readonly="true" /></div>
                    <div className="col-md-6"><label className="form-label small mb-1" htmlFor="professional-surname">Apellido</label><input id="professional-surname" className={READ_ONLY_INPUT} value={form.surname} readOnly tabIndex={-1} aria-readonly="true" /></div>
                    <div className="col-12"><label className="form-label small mb-1" htmlFor="professional-role">Actúa en calidad de</label><input id="professional-role" className={READ_ONLY_INPUT} value={form.role} readOnly tabIndex={-1} aria-readonly="true" />
                        <small className="text-muted d-block mt-1">{registrationLocked(editing)
                            ? 'Nombre, apellido, rol y matrícula se corrigen en Actualizar (5.2).'
                            : 'Nombre, apellido y rol se corrigen en Actualizar (5.2).'}</small></div>
                    <div className="col-md-6"><label className="form-label small mb-1" htmlFor="professional-registration">No. Matrícula Profesional</label>
                        {registrationLocked(editing)
                            ? <input id="professional-registration" className={READ_ONLY_INPUT} value={form.registration} readOnly tabIndex={-1} aria-readonly="true" />
                            : <input id="professional-registration" className="form-control" maxLength={255} value={form.registration} onChange={event => updateForm('registration', event.target.value)} />}</div>
                    <div className="col-md-6"><label className="form-label small mb-1" htmlFor="professional-registration_date">Fecha expedición Matrícula</label>
                        {registrationLocked(editing)
                            ? <input id="professional-registration_date" className={READ_ONLY_INPUT} type="date" value={form.registration_date} readOnly tabIndex={-1} aria-readonly="true" />
                            : <input id="professional-registration_date" className="form-control" type="date" max={localTodayIso()} value={form.registration_date} onChange={event => updateForm('registration_date', event.target.value)} />}</div>
                    <div className="col-md-6"><label className="form-label small mb-1" htmlFor="professional-registration_certificate_id">ID certificado vigencia</label><input id="professional-registration_certificate_id" className="form-control" value={form.registration_certificate_id} onChange={event => updateForm('registration_certificate_id', event.target.value)} /></div>
                    <div className="col-md-6"><label className="form-label small mb-1" htmlFor="professional-registration_certificate_date">Fecha certificado vigencia</label><input id="professional-registration_certificate_date" className="form-control" type="date" value={form.registration_certificate_date} onChange={event => updateForm('registration_certificate_date', event.target.value)} /></div>
                    <div className="col-12" aria-live="polite">{statusWillReset ? <small className="text-warning d-block" id="professional-certificate-status-reset">{CERTIFICATE_STATUS_RESET_NOTE}</small> : null}</div>
                    <div className="col-12"><span className="small fw-semibold d-block">Experiencia específica en el rol</span></div>
                    <div className="col-6"><label className="form-label small mb-1" htmlFor="professional-experience-years">Años</label><input id="professional-experience-years" className="form-control" type="text" inputMode="numeric" maxLength={2} placeholder="Años" value={form.years} onChange={event => updateForm('years', event.target.value)} /></div>
                    <div className="col-6"><label className="form-label small mb-1" htmlFor="professional-experience-months">Meses (0 a 11)</label><input id="professional-experience-months" className="form-control" type="text" inputMode="numeric" maxLength={2} placeholder="Meses" value={form.months} onChange={event => updateForm('months', event.target.value)} /></div>
                </div>
                <div className="sticky bottom-0 -mx-3 mt-3 flex justify-end gap-2 border-t border-border bg-card px-3 py-2"><Button type="button" variant="outline" onClick={closeForm} disabled={saving}>Cancelar</Button><Button type="submit" disabled={saving}>{saving ? 'Guardando...' : 'Guardar profesional'}</Button></div>
            </form>
        </Modal>
    </section>;
}
