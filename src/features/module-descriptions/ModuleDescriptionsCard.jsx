import { useEffect, useState } from 'react';
import { Badge } from '@/shared/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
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
        <Collapsible open={open} onOpenChange={setOpen} className="rounded-md border" data-module={module.id}>
            <CollapsibleTrigger className="flex w-full items-center gap-2 bg-transparent px-3 py-2 text-left">
                <Icon name={module.icon} size={16} aria-hidden="true" />
                <span className="text-sm font-semibold">{module.label}</span>
                {updatedLabel ? <Badge variant="outline">{updatedLabel}</Badge> : null}
                {text && entry.author ? <span className="text-xs text-muted-foreground">{entry.author}</span> : null}
                <Icon name={open ? 'ChevronUp' : 'ChevronDown'} size={16} className="ml-auto" aria-hidden="true" />
            </CollapsibleTrigger>
            <CollapsibleContent className="border-t px-3 py-2">
                {text
                    ? <p className="mb-0 text-sm" style={{ whiteSpace: 'pre-wrap' }}>{text}</p>
                    : <p className="mb-0 text-sm text-muted-foreground">{EMPTY_TEXT}</p>}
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
        <Card className="my-3" aria-label="Descripciones de otros módulos">
            <CardHeader className="flex-row items-center justify-between space-y-0 p-3">
                <CardTitle className="text-base">Descripciones de otros módulos</CardTitle>
                <Badge variant="secondary" className="gap-1">
                    <Icon name="Lock" size={12} aria-hidden="true" /> Solo lectura
                </Badge>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 p-3 pt-0">
                {state.status === 'loading' ? <p className="mb-0 text-sm text-muted-foreground" role="status">Cargando descripciones…</p> : null}
                {state.status === 'error' ? <IllustratedState variant="load-error" size="compact" /> : null}
                {state.status === 'ready' ? otherModules.map((module) => (
                    <DescriptionItem key={module.id} module={module} entry={state.data?.[module.id] ?? null} />
                )) : null}
            </CardContent>
        </Card>
    );
}
