import { useState } from 'react';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Icon } from '@/shared/components/icon';
import { blockSequence, entryText, isPartSelected, replacingPart } from './state';

const MAX_SUMMARY = 260;

/** A part replaced by a selected alternative is shown off and cannot be turned on. */
const replacedHint = (replacement) => replacement && <span className="rp-tag">Reemplazado por «{replacement.label || replacement.id}»</span>;

/** Text of an optional part, with "…" where its data goes. */
function summarize(part, draft) {
  const text = entryText(draft, part).replace(/\{\{[^}]+\}\}/g, '…').replace(/\*\*|__|\+\+/g, '').trim();
  const short = text.length > MAX_SUMMARY ? `${text.slice(0, MAX_SUMMARY).trimEnd()} […]` : text;
  return <>{part.label && <b>{part.label}. </b>}{short}</>;
}

function Status({ section, missingCount }) {
  if (section.block && !section.included) return null;
  if (missingCount) return <span className="rp-tag rp-tag-missing">faltan {missingCount}</span>;
  if (section.isEmpty) return <span className="rp-tag rp-tag-missing">sin contenido</span>;
  if (section.needsConfirmation) return <span className="rp-tag rp-tag-missing">por confirmar</span>;
  if (section.block && !section.block.custom && !section.required.length) return <span className="rp-tag">general</span>;
  return <span className="rp-tag rp-tag-ok">completo</span>;
}

function ToolButton({ label, icon, className = '', ...props }) {
  return (
    <Button type="button" variant="outline" className={`rp-tool ${className}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} size={12} />
    </Button>
  );
}

/** Turns any text of the considerando on or off, and adds free paragraphs and subitems. */
function ContentEditor({ block, name, draft, disabled, hasProblems, flaggedIds, actions }) {
  const [isOpen, setIsOpen] = useState(false);
  const sequence = blockSequence(draft, block);
  const free = draft.free[block.id] || [];
  return (
    <details id={`rec-content-${block.id}`} tabIndex={-1} open={isOpen || hasProblems} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
      <summary>Quitar, restaurar o agregar textos{free.length > 0 ? ` (${free.length} propios)` : ''}</summary>
      <div className="rp-content">
        {sequence.map(({ group, entry }, position) => (group
          // A free considerando has its own text box.
          // A `variant` text is chosen by a field of the block, not by a box.
          ? !block.custom && group.filter((part) => !part.optional && !part.variant).map((part) => {
            const replacement = replacingPart(draft, block.parts, part);
            return (
              <label key={part.id} className="rp-check">
                <input
                  type="checkbox"
                  checked={isPartSelected(draft, part) && !replacement}
                  disabled={disabled || Boolean(replacement) || Boolean(part.requires && !isPartSelected(draft, block.parts.find((other) => other.id === part.requires)))}
                  onChange={(event) => actions.togglePart(part.id, event.target.checked)}
                />
                <span>{flaggedIds.has(part.id) && <span className="rp-tag rp-tag-missing">Solo reconocimiento</span>} {replacedHint(replacement)} {summarize(part, draft)}</span>
              </label>
            );
          }).concat(group.filter((part) => part.optional).map((part) => (
            <p key={part.id} className="rp-note">{part.label} (se activa arriba)</p>
          )))
          : (
            <div key={entry.id} className="rp-free">
              <div className="rp-row">
                <Label htmlFor={`rec-free-${entry.id}`} className="rp-label rp-grow">{entry.kind === 'item' ? 'Subítem propio' : 'Párrafo propio'}</Label>
                <div className="rp-tools">
                  <ToolButton label={`Subir el texto propio ${free.indexOf(entry) + 1} de ${name}`} icon="ChevronUp" disabled={disabled || position === 0} onClick={() => actions.moveText(block, entry.id, -1)} />
                  <ToolButton label={`Bajar el texto propio ${free.indexOf(entry) + 1} de ${name}`} icon="ChevronDown" disabled={disabled || position === sequence.length - 1} onClick={() => actions.moveText(block, entry.id, 1)} />
                  <ToolButton label={`Eliminar el texto propio ${free.indexOf(entry) + 1} de ${name}`} icon="X" className="rp-tool-delete" disabled={disabled} onClick={() => actions.removeText(block.id, entry)} />
                </div>
              </div>
              <textarea
                id={`rec-free-${entry.id}`}
                rows={2}
                className={`rp-control${entry.text.trim() ? '' : ' rp-control-empty'}`}
                aria-required="true"
                aria-invalid={!entry.text.trim() || undefined}
                value={entry.text}
                disabled={disabled}
                onChange={(event) => actions.editText(block.id, entry.id, event.target.value)}
              />
            </div>
          )))}
        <div className="rp-row">
          <Button type="button" variant="outline" className="rp-button" disabled={disabled} aria-label={`Agregar un párrafo en ${name}`} onClick={() => { setIsOpen(true); actions.addText(block, 'paragraph'); }}>+ PÁRRAFO</Button>
          <Button type="button" variant="outline" className="rp-button" disabled={disabled} aria-label={`Agregar un subítem en ${name}`} onClick={() => { setIsOpen(true); actions.addText(block, 'item'); }}>+ SUBÍTEM</Button>
        </div>
      </div>
    </details>
  );
}

export default function RecognitionSection({ section, template, draft, missingCount, position, total, disabled, actions, renderField, children }) {
  const { block } = section;
  const included = !block || section.included;
  const name = block ? `el considerando ${section.title}` : section.title;
  const options = block && included ? block.parts.filter((part) => part.optional) : [];
  // Texts of the template can be edited, but they are not case data.
  const modelTexts = section.fields.filter((key) => template.fieldsByKey[key].defaultText && template.fieldsByKey[key].type === 'area');
  const caseFields = section.fields.filter((key) => !modelTexts.includes(key));
  const reused = (included && section.reused) || [];
  const flaggedIds = new Set((section.onlyRecognition || []).map((part) => part.id));

  return (
    <section className={`rp-card${included ? '' : ' rp-card-soft'}`} aria-label={section.title}>
      <div className="rp-card-head">
        <span className="rp-ordinal">{block ? section.ordinal || '(omitido)' : 'Encabezado'}</span>
        <h5>{section.title}</h5>
        <Status section={section} missingCount={missingCount} />
        {block && !block.custom && (block.defaultOn === false || !included) && (
          <label className="rp-check rp-include">
            <input type="checkbox" checked={included} disabled={disabled} aria-label={`Incluir ${name}`} onChange={(event) => actions.include(block.id, event.target.checked)} />
            incluir
          </label>
        )}
        {block && (
          <div className="rp-tools">
            <ToolButton label={`Subir ${name}`} icon="ChevronUp" disabled={disabled || position === 0} onClick={() => actions.move(block.id, -1)} />
            <ToolButton label={`Bajar ${name}`} icon="ChevronDown" disabled={disabled || position === total - 1} onClick={() => actions.move(block.id, 1)} />
            <ToolButton label={`Agregar un considerando después de ${section.title}`} icon="Plus" disabled={disabled} onClick={() => actions.add(block.id)} />
            <ToolButton label={`Eliminar ${name}`} icon="X" className="rp-tool-delete" disabled={disabled} onClick={() => actions.remove(block.id)} />
          </div>
        )}
      </div>

      {flaggedIds.size > 0 && block.onlyRecognition && <p className="rp-flag">Solo reconocimiento: elimine si no aplica.</p>}
      {section.isEmpty && <p className="rp-flag" role="alert">Este considerando no tiene contenido. Active o agregue un texto, o elimine el considerando.</p>}

      {block?.custom && (
        <div className="rp-grid-fields">
          <div className="rp-wide">
            <Label htmlFor={`rec-title-${block.id}`} className="rp-label">Título interno (no sale en el documento)</Label>
            <Input id={`rec-title-${block.id}`} className="rp-control" value={draft.custom[block.id].title} disabled={disabled} onChange={(event) => actions.editCustom(block.id, { title: event.target.value })} />
          </div>
          <div className="rp-wide">
            <Label htmlFor={`rec-custom-${block.id}`} className="rp-label">Texto del considerando</Label>
            <textarea id={`rec-custom-${block.id}`} rows={4} className={`rp-control${block.text.trim() ? '' : ' rp-control-empty'}`} aria-required="true" aria-invalid={!block.text.trim() || undefined} value={block.text} disabled={disabled} onChange={(event) => actions.editCustom(block.id, { text: event.target.value })} />
          </div>
        </div>
      )}

      {options.length > 0 && (
        <fieldset className="rp-options">
          <legend>Subítems a incluir</legend>
          {options.map((part) => {
            const replacement = replacingPart(draft, block.parts, part);
            return (
              <label key={part.id} className="rp-check">
                <input
                  type="checkbox"
                  checked={isPartSelected(draft, part) && !replacement}
                  disabled={disabled || Boolean(replacement) || Boolean(part.requires && !isPartSelected(draft, block.parts.find((entry) => entry.id === part.requires)))}
                  onChange={(event) => actions.togglePart(part.id, event.target.checked)}
                />
                <span>{flaggedIds.has(part.id) && <span className="rp-tag rp-tag-missing">Solo reconocimiento: elimine si no aplica</span>} {replacedHint(replacement)} {summarize(part, draft)}</span>
              </label>
            );
          })}
        </fieldset>
      )}

      {caseFields.length > 0 && <div className="rp-grid-fields">{caseFields.map(renderField)}</div>}
      {children}
      {modelTexts.length > 0 && (
        <details>
          <summary>Textos del modelo que se pueden ajustar ({modelTexts.length})</summary>
          <div className="rp-grid-fields">{modelTexts.map(renderField)}</div>
        </details>
      )}
      {block && included && (
        <ContentEditor
          block={block}
          name={name}
          draft={draft}
          disabled={disabled}
          hasProblems={section.isEmpty}
          flaggedIds={flaggedIds}
          actions={actions}
        />
      )}
      {reused.length > 0 && <p className="rp-note">Reutiliza datos ya ingresados: {reused.map((key) => template.fieldsByKey[key].label).join(', ')}.</p>}
      {block && included && !block.custom && !section.required.length && <p className="rp-note">Texto general: no requiere datos particulares.</p>}

      {section.needsConfirmation && (
        <div className="rp-confirm">
          <span>
            {section.canConfirm
              ? flaggedIds.size
                ? 'El numeral 1.1 no incluye F. Elimine los textos que son solo de reconocimiento o confirme que aplican.'
                : section.assertion
                ? 'Verifique el texto y los datos de este bloque en la vista previa y confírmelos.'
                : 'Revise los datos marcados «Por confirmar» y confírmelos.'
              : 'Complete los datos de este bloque para poder confirmarlo.'}
          </span>
          <Button id={`rec-confirm-${section.id}`} type="button" className="rp-button" aria-disabled={disabled || !section.canConfirm} style={section.canConfirm ? undefined : { opacity: 0.65 }} aria-label={`Confirmar ${name}`} onClick={() => { if (!disabled && section.canConfirm) actions.confirm(section); }}>
            CONFIRMAR
          </Button>
        </div>
      )}
    </section>
  );
}
