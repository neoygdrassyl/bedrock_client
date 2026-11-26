import { useEffect, useState } from 'react';
import { Badge } from '@/shared/ui/badge';
import ObservationPanel from '@/shared/components/ObservationPanel';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/shared/ui/collapsible';
import { Icon } from '@/shared/components/icon';
import { IllustratedState } from '@/shared/components/feedback/IllustratedState';
import { logError } from '@/shared/observability/logger';
import { richTextToPlainText } from '@/shared/utils/richTextBlockNote';
import { fetchModuleDescriptions } from './api/moduleDescriptions.service';
import { MODULE_DESCRIPTION_MODULES, formatUpdatedLabel } from './moduleDescriptions.meta';

const EMPTY_TEXT = 'Este módulo aún no tiene una descripción.';

function descriptionText(entry) {
    if (!entry?.content) return '';
    return (entry.format === 'blocknote' ? richTextToPlainText(entry.content) : String(entry.content)).trim();
}

function DescriptionItem({ module, entry }) {
    const [open, setOpen] = useState(false);
    const text = descriptionText(entry);
    const updatedLabel = text ? formatUpdatedLabel(entry.updatedAt) : null;

    return (
        <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border border-border bg-background" data-module={module.id}>
            {/* Explicit text colours: the app's global button styles would otherwise fade the trigger text. */}
            <CollapsibleTrigger className="flex w-full items-center gap-2 border-0 bg-transparent px-3 py-2 text-left text-foreground">
                <Icon name={open ? 'ChevronDown' : 'ChevronRight'} size={14} className="text-muted-foreground" aria-hidden="true" />
                <Icon name={module.icon} size={14} className="text-foreground" aria-hidden="true" />
                <span className="text-xs font-semibold text-foreground">{module.label}</span>
                {text && entry.author ? <><span className="text-xs text-muted-foreground" aria-hidden="true">·</span><span className="text-xs text-muted-foreground">{entry.author}</span></> : null}
                {updatedLabel ? <Badge variant="outline" className="ml-auto text-[11px] font-normal">{updatedLabel}</Badge> : null}
            </CollapsibleTrigger>
            <CollapsibleContent className="px-3 pb-3">
                {/* Same look as the read-only description boxes of the modules. */}
                <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs leading-5 text-foreground">
                    {text
                        ? <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{text}</p>
                        : <p className="mb-0 italic text-muted-foreground">{EMPTY_TEXT}</p>}
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
}

export default function ModuleDescriptionsCard({ expedienteId, moduloActual }) {
    const [state, setState] = useState({ status: 'loading', data: null });

    useEffect(() => {
        if (!expedienteId) return undefined;
        let active = true;
        setState((current) => (current.data ? current : { status: 'loading', data: null }));
        fetchModuleDescriptions(expedienteId)
            .then((data) => { if (active) setState({ status: 'ready', data }); })
            .catch((error) => {
                logError('ui_load_failed', error, { feature: 'module-descriptions', expedienteId });
                if (active) setState({ status: 'error', data: null });
            });
        return () => { active = false; };
    }, [expedienteId]);

    const otherModules = MODULE_DESCRIPTION_MODULES.filter((module) => module.id !== moduloActual);

    return (
        // Same frame as the modules' own description sections (ObservationPanel), so the three blocks line up.
        <ObservationPanel
            collapsible={false}
            className="my-3 [&_.op__label]:w-full"
            title={<span className="flex w-full items-center justify-between gap-2">
                <span className="flex items-center gap-1.5"><Icon name="Eye" size={14} aria-hidden="true" />Descripciones de otros módulos</span>
                <Badge variant="outline" className="gap-1 bg-background text-[11px] font-normal">
                    <Icon name="Lock" size={11} aria-hidden="true" /> Solo lectura
                </Badge>
            </span>}
        >
            <section aria-label="Descripciones de otros módulos" className="flex flex-col gap-2">
                {state.status === 'loading' ? <p className="mb-0 text-sm text-muted-foreground" role="status">Cargando descripciones…</p> : null}
                {state.status === 'error' ? <IllustratedState variant="load-error" size="compact" /> : null}
                {state.status === 'ready' ? otherModules.map((module) => (
                    <DescriptionItem key={module.id} module={module} entry={state.data?.[module.id] ?? null} />
                )) : null}
            </section>
        </ObservationPanel>
    );
}
