import { useEffect, useMemo, useState } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@/shared/ui/alert';
import { Icon } from '@/shared/components/icon';
import FUNService from '../../api/fun.service';
import { fetchLatestValidityCertificates } from '../../api/registryValidityCertificates';
import { ELIGIBILITY_MODE, fetchPostgraduateEligibility } from '../../api/registryPostgraduateEligibility';
import ProfessionalVerificationGrid from './ProfessionalVerificationGrid';
import { registryAutofillApplies, registryCertificateFor } from './registryValidityAutofill';
import { ownPostgraduateApplies, postgraduateAutomaticApplies, postgraduateStateOf } from './registryPostgraduateAutofill';
import { MISSING_DATA_NOTE, missingDataLines, missingDataOf } from './professionalMissingData';

const DOCUMENTS = ['Cédula', 'Matrícula', 'Certificado matricula', 'Hoja de vida', 'Postgrado', 'Certificados'];
// POSTGRADO (postgraduate_applicable) is not here: it is automatic and read only, and this grid sends it only to a
// server without the feature (ELIGIBILITY_MODE.LEGACY), where it keeps the old editable select.
const TOGGLE_FIELDS = ['signature_original_fun', 'signature_original_plans', 'signature_matches_plans', 'registration_validity'];
const POSTGRADUATE_FIELD = 'postgraduate_applicable';
const CERTIFICATE_STATUS_FIELD = 'registration_certificate_status';
const CERTIFICATE_STATUSES = ['HABILITADO', 'INHABILITADO'];
const isTrue = value => value === true || value === 1 || value === '1' || value === 'true';
const isActive = value => value !== false && value !== 0 && value !== '0';
const overrideKey = (id, field) => `${id}::${field}`;
const normalizeField = (field, raw) => {
    if (TOGGLE_FIELDS.includes(field) || field === POSTGRADUATE_FIELD) return isTrue(raw);
    if (field === CERTIFICATE_STATUS_FIELD) return CERTIFICATE_STATUSES.includes(raw) ? raw : '';
    return Math.trunc(Number(raw || 0));
};
const documentIds = value => {
    const ids = String(value || '').split(',').slice(0, DOCUMENTS.length);
    return [...ids, ...Array(Math.max(0, DOCUMENTS.length - ids.length)).fill('')];
};

// "5.2. Profesionales responsables" of the legal module: the FUN 5.2 rows with their verification. Only the inline
// selects (certificate ESTADO, firmas and, against a server without the automatic POSTGRADO, the legacy POSTGRADO) are
// edited here; the rest of a row is entered in BD PROFESIONALES and updated in Actualizar (5.2), as the missing-data
// note says.
export default function ProfessionalDataGrid({ currentItem, currentVersion, requestUpdate, viewModel }) {
    const sharedSection = viewModel?.sections?.find(section => section.id === 'professionals');
    const professionals = Array.isArray(sharedSection?.rows) ? sharedSection.rows : (Array.isArray(currentItem?.fun_52s) ? currentItem.fun_52s : []);
    const [inlineSavingIds, setInlineSavingIds] = useState(() => new Set());
    const [inlineOverrides, setInlineOverrides] = useState({});
    const [inlineError, setInlineError] = useState('');
    const [missingOpen, setMissingOpen] = useState(false);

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
    // the server has the feature (a 404 keeps the legacy editable select); closed ones always show their stored value.
    // It is asked again when the window regains focus (after an update in Actualizar or BD PROFESIONALES).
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
    // The registry certificate a row shows in place of its own empty ID and date. Saving ESTADO makes it the row's own;
    // the other inline selects leave the row's certificate untouched.
    const shownRegistryCertificate = professional => registryCertificateFor(professional, registryCertificates);
    // The rows missing data the legal module cannot fill, judged on what the table shows (see professionalMissingData).
    const missingLines = missingDataLines(professionals.map(professional => {
        const registryCertificate = shownRegistryCertificate(professional);
        return {
            professional,
            missing: missingDataOf(professional, {
                certificate: registryCertificate
                    ? { id: registryCertificate.code, date: registryCertificate.issueDate }
                    : { id: professional.registration_certificate_id, date: professional.registration_certificate_date },
                postgraduateApplies: postgraduateStateFor(professional).applies,
            }),
        };
    }));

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
                title={`Postgrado: ${applies ? 'APORTÓ' : 'NO APORTÓ'}`}
                className={`h-7 w-auto cursor-pointer appearance-none rounded-md border border-border bg-background ps-2 pe-6 text-left text-[11px] font-semibold leading-none focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-wait disabled:opacity-60 ${applies ? 'text-emerald-700' : 'text-muted-foreground'}`}
                value={applies ? '1' : '0'}
                disabled={savingInline}
                aria-busy={savingInline}
                onMouseDown={event => event.stopPropagation()}
                onClick={event => event.stopPropagation()}
                onKeyDown={event => event.stopPropagation()}
                onChange={event => persistField(professional, POSTGRADUATE_FIELD, event.target.value === '1')}
            >
                <option value="0">NO APORTÓ</option>
                <option value="1">APORTÓ</option>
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
        {/* The module's own (primary) tone with a warning icon. Collapsed by default to save space: only the header
            (icon, title and how many professionals) shows until the user opens it. */}
        {missingLines.length ? <Alert variant="default" role="status" className="mb-3 py-2 text-xs" data-missing-data-note>
            <Icon name="AlertTriangle" size={16} />
            <AlertDescription className="w-full text-xs">
                <button type="button" className="flex w-full items-center justify-between gap-2 border-0 bg-transparent p-0 text-left text-foreground"
                    aria-expanded={missingOpen} aria-controls="professional-missing-data-detail"
                    onClick={() => setMissingOpen(open => !open)}>
                    <AlertTitle className="text-xs text-foreground">
                        Información faltante ({missingLines.length} {missingLines.length === 1 ? 'profesional' : 'profesionales'})
                    </AlertTitle>
                    <span className="flex items-center gap-1 text-[11px] text-[hsl(var(--primary))]">
                        {missingOpen ? 'Ocultar' : 'Ver detalle'}
                        <Icon name={missingOpen ? 'ChevronUp' : 'ChevronDown'} size={14} />
                    </span>
                </button>
                {missingOpen ? <div id="professional-missing-data-detail" className="mt-1">
                    <p className="mb-0 text-muted-foreground">{MISSING_DATA_NOTE}</p>
                    <ul className="mb-0 mt-1 list-disc ps-4">
                        {missingLines.map(line => <li key={line.id || line.text}>{line.text}</li>)}
                    </ul>
                </div> : null}
            </AlertDescription>
        </Alert> : null}
        {inlineError ? <p className="mb-2 text-xs text-destructive" role="alert">{inlineError}</p> : null}
        <ProfessionalVerificationGrid
            professionals={professionals}
            legalFilingDate={legalFilingDate}
            registryCertificates={registryCertificates}
            postgraduateStateFor={postgraduateStateFor}
            renderPostgraduate={legacyPostgraduate ? renderLegacyPostgraduateSelect : undefined}
            renderCertificateStatus={renderCertificateStatusSelect}
            renderSignatureOriginal={professional => renderToggleSelect(professional, 'signature_original_fun', 'FUN')}
            renderSignaturePlans={professional => renderToggleSelect(professional, 'signature_original_plans', 'PLANOS')}
            renderSignatureMatches={professional => renderToggleSelect(professional, 'signature_matches_plans', 'COINCIDE')}
        />
    </section>;
}
