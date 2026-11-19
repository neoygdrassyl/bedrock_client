import ChangeLogTable from './ChangeLogTable.jsx';
import { CHANGE_LOG_VALUE_COLUMNS } from './changeLogColumns.js';

const COLUMNS = [
  { key: 'targetId', label: 'ID', cellClassName: 'text-center font-semibold' },
  { key: 'date', label: 'FECHA', cellClassName: 'whitespace-nowrap' },
  { key: 'responsibleName', label: 'RESPONSABLE', cellClassName: 'text-center', useEntryResponsibleFallback: false },
  { key: 'category', label: 'CATEGORÍA', className: 'w-32', cellClassName: 'w-32' },
  ...CHANGE_LOG_VALUE_COLUMNS,
  { key: 'support', label: 'SOPORTE' },
  { key: 'receiptStatus', label: 'RADICACIÓN', cellClassName: 'text-center font-semibold' },
  { key: 'action', label: 'ACCIÓN', className: 'w-16', cellClassName: 'w-16 text-center' },
];

export default function SustainableConstructionChangeLogTable(props) {
  return <ChangeLogTable
    {...props}
    ariaLabel="Bitácora de cambios de construcción sostenible"
    title="Bitácora de cambios de construcción sostenible"
    description="Los cambios detectados se registran al actualizar el anexo."
    columns={COLUMNS}
    actionLabel="Revertir cambio"
    actionIcon="undo"
    actionClassName="text-primary hover:bg-primary/10"
    sectionProps={{ 'data-sustainable-construction-change-log': true }}
  />;
}
