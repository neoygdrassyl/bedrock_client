import { Button } from '@/shared/ui/button';
import { Icon } from '@/shared/components/icon';
import TechnicalInput from './TechnicalInput.jsx';

// One technical boundary drawn as two table rows: the X coordinates on the first, the Y coordinates on the second,
// and the remaining fields shared by both rows (rowSpan 2).
const TechnicalBoundaryRows = ({ row, rowNumber, errors, isSaving, striped, showSeparator, onChange, onRemove }) => {
  const sharedCellLabel = (label) => `Lindero técnico ${rowNumber}: ${label}, celda compartida por las dos filas.`;
  const cellClassName = `border-b border-r border-border px-2 py-0.5 align-middle${showSeparator ? ' border-t-2 border-t-slate-300 dark:border-t-slate-600' : ''}`;
  const rowClassName = striped ? 'bg-slate-50/70 dark:bg-slate-800/30' : '';
  const sharedCellProps = (label, className = cellClassName) => ({ rowSpan: 2, 'aria-rowspan': 2, 'aria-label': sharedCellLabel(label), className });
  const input = (field, shared = false, numeric = false) => <TechnicalInput row={row} rowNumber={rowNumber} field={field} shared={shared} error={errors?.[field]} className={numeric ? 'text-end tabular-nums' : ''} onChange={event => onChange(row.rowKey, field, event.target.value)} />;
  const axis = (point, value) => <td className={`${cellClassName} text-center`} aria-label={`Eje ${value} del punto ${point} del lindero ${rowNumber}`}><span aria-hidden="true">{value}</span></td>;

  return <>
    <tr className={rowClassName}>
      <th {...sharedCellProps(`lindero ${rowNumber}`)} scope="rowgroup">{rowNumber}</th>
      <td {...sharedCellProps('lindero')}>{input('lindero', true)}</td>
      <td {...sharedCellProps('etiqueta del punto inicial')}>{input('puntoInicialEtiqueta', true)}</td>
      {axis('inicial', 'X')}
      <td className={cellClassName}>{input('puntoInicialX', false, true)}</td>
      <td {...sharedCellProps('etiqueta del punto final')}>{input('puntoFinalEtiqueta', true)}</td>
      {axis('final', 'X')}
      <td className={cellClassName}>{input('puntoFinalX', false, true)}</td>
      <td {...sharedCellProps('distancia')}>{input('distancia', true, true)}</td>
      <td {...sharedCellProps('colindante')}>{input('colindante', true)}</td>
      <td {...sharedCellProps('acción', `${cellClassName} last:border-r-0`)}><Button type="button" variant="destructive" size="sm" disabled={isSaving} aria-label={`Eliminar lindero técnico ${rowNumber}`} onClick={() => onRemove(row)}><Icon name="trash-alt" size={16} /></Button></td>
    </tr>
    <tr className={rowClassName}>
      {axis('inicial', 'Y')}
      <td className={cellClassName}>{input('puntoInicialY', false, true)}</td>
      {axis('final', 'Y')}
      <td className={cellClassName}>{input('puntoFinalY', false, true)}</td>
    </tr>
  </>;
};

export default TechnicalBoundaryRows;
