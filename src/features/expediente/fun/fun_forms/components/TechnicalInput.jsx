const TECHNICAL_FIELDS = {
  lindero: { label: 'Lindero' },
  puntoInicialEtiqueta: { label: 'Etiqueta punto inicial', pattern: '[A-Za-z0-9]+' },
  puntoInicialX: { label: 'Punto inicial X', inputMode: 'decimal' },
  puntoInicialY: { label: 'Punto inicial Y', inputMode: 'decimal' },
  puntoFinalEtiqueta: { label: 'Etiqueta punto final', pattern: '[A-Za-z0-9]+' },
  puntoFinalX: { label: 'Punto final X', inputMode: 'decimal' },
  puntoFinalY: { label: 'Punto final Y', inputMode: 'decimal' },
  distancia: { label: 'Distancia (m)', inputMode: 'decimal' },
  colindante: { label: 'Colindante' },
};

// One editable cell of a technical boundary row. Its id (`f_4t_<rowKey>_<field>`) is what FUN 4 focuses on a
// validation error.
const TechnicalInput = ({ row, rowNumber, field, shared = false, error, className = '', onChange }) => {
  const { label, inputMode, pattern } = TECHNICAL_FIELDS[field];
  const inputId = `f_4t_${row.rowKey}_${field}`;
  const context = shared ? ', campo compartido por las dos filas' : '';
  const accessibleLabel = `${label} del lindero ${rowNumber}${context}`;

  return <div>
    <label className="visually-hidden" htmlFor={inputId}>{accessibleLabel}</label>
    <input type="text" inputMode={inputMode} pattern={pattern} value={row[field] ?? ''} className={`form-control form-control-sm h-7 py-0 leading-tight${error ? ' is-invalid' : ''}${className ? ` ${className}` : ''}`} id={inputId} aria-label={accessibleLabel} aria-invalid={Boolean(error)} aria-describedby={error ? `${inputId}-error` : undefined} onChange={onChange} />
    {error ? <div id={`${inputId}-error`} className="invalid-feedback" role="alert">{error}</div> : null}
  </div>;
};

export default TechnicalInput;
