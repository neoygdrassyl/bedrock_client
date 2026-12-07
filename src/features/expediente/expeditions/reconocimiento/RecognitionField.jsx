import { useLayoutEffect, useRef } from 'react';
import { Button } from '@/shared/ui/button';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { termProblem } from './format';
import { isFieldFilled } from './state';

export default function RecognitionField({ template, fieldKey, fields, required, disabled, onChange, onReset, action }) {
  const definition = template.fieldsByKey[fieldKey];
  const field = fields[fieldKey];
  const id = `rec-field-${fieldKey}`;
  const helpId = `${id}-help`;
  const missing = required && !isFieldFilled(template, fieldKey, fields);
  const needsConfirmation = !missing && field.needsConfirmation;
  const isArea = definition.type === 'area';
  const areaRef = useRef(null);
  // The text can be long, so the box grows with it. While hidden it has no height to measure.
  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!definition.singleLine || !area) return;
    area.style.height = 'auto';
    if (area.scrollHeight) area.style.height = `${area.scrollHeight + area.offsetHeight - area.clientHeight}px`;
    else area.style.removeProperty('height');
  }, [definition.singleLine, field.value]);
  const invalidAmount = missing && definition.type === 'money' && field.value.trim();
  const help = [
    definition.help,
    invalidAmount && 'Ingrese un valor mayor que cero, por ejemplo 1.250.000. Si este pago no aplica, desmárquelo.',
    missing && definition.type === 'term' && field.value.trim() && termProblem(field.value),
    needsConfirmation && 'Por confirmar.',
    field.manual && field.hasSource && 'Valor editado.',
    !field.manual && field.origin && `Origen: ${field.origin}.`,
    (needsConfirmation || missing) && field.note,
  ].filter(Boolean).join(' ');
  const controlProps = {
    id,
    disabled,
    value: field.value,
    placeholder: definition.placeholder,
    maxLength: definition.maxLength,
    className: `rp-control${missing || needsConfirmation ? ' rp-control-empty' : ''}`,
    'aria-required': required || undefined,
    'aria-invalid': missing || undefined,
    'aria-describedby': help ? helpId : undefined,
    onChange: (event) => onChange(fieldKey, event.target.value),
  };

  return (
    <div className={`rp-field${isArea || definition.type === 'list' ? ' rp-wide' : ''}`}>
      <Label htmlFor={id} className="rp-label">{definition.label}</Label>
      <div className="rp-row">
        {isArea && <textarea ref={areaRef} {...controlProps} rows={2} />}
        {definition.type === 'select' && (
          <select {...controlProps}>
            <option value="">Seleccione una opción</option>
            {definition.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        )}
        {!isArea && definition.type !== 'select' && (
          <Input {...controlProps} type={definition.type === 'date' ? 'date' : 'text'} inputMode={definition.type === 'money' ? 'decimal' : undefined} />
        )}
        {action}
      </div>
      {(help || (field.manual && field.hasSource)) && (
        <p className="rp-note">
          <span id={helpId}>{help}</span>
          {field.manual && field.hasSource && (
            <Button type="button" variant="link" className="rp-link" disabled={disabled} aria-label={`Restaurar el valor original de ${definition.label}`} onClick={() => onReset(fieldKey)}>
              Restaurar
            </Button>
          )}
        </p>
      )}
    </div>
  );
}
