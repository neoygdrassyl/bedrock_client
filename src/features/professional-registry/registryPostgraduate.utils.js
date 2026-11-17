// Postgraduate degrees ("Postgrado" tab): the closed lists, the form rules and the multipart form. Same codes, labels,
// limits and messages as the server (professional-registry-postgraduate-input).

export const DEGREE_TYPES = [
  { code: 'ESPECIALIZACION', label: 'ESPECIALIZACIÓN', example: 'Ej.: Especialización en …' },
  { code: 'MAESTRIA', label: 'MAESTRÍA', example: 'Ej.: Maestría en …' },
  { code: 'DOCTORADO', label: 'DOCTORADO', example: 'Ej.: Doctorado en …' },
  { code: 'POSTDOCTORADO', label: 'POST-DOCTORADO', example: 'Ej.: Post-doctorado en …' },
];

export const KNOWLEDGE_AREAS = [
  { code: 'CONSTRUCCION', label: 'Construcción' },
  { code: 'ESTRUCTURAS', label: 'Estructuras' },
  { code: 'GEOTECNIA', label: 'Geotecnia' },
  { code: 'INGENIERIA', label: 'Ingeniería' },
  { code: 'INGENIERIA_CIVIL_GEOTECNIA', label: 'Ingeniería civil con énfasis en geotecnia' },
  { code: 'INGENIERIA_SISMICA', label: 'Ingeniería sísmica' },
];

export const NAME_LIMITS = { min: 5, max: 255 };
// The answers of the yes/no questions, as the form keeps them and the server reads them.
export const YES = 'true';
export const NO = 'false';

export const MESSAGES = {
  degreeType: 'Seleccione el tipo de postgrado.',
  knowledgeArea: 'Seleccione el área de conocimiento.',
  name: `Ingrese el nombre completo del postgrado (mínimo ${NAME_LIMITS.min} caracteres).`,
  nameMax: `El nombre del postgrado puede tener máximo ${NAME_LIMITS.max} caracteres.`,
  duplicate: 'Este profesional ya tiene registrado un postgrado del mismo tipo con ese nombre.',
  isForeign: 'Indique si el postgrado es extranjero.',
  isValidated: 'Indique si el postgrado está convalidado.',
  file: 'El soporte debe ser un archivo PDF, JPG o PNG.',
};

export const SUPPORT_ACCEPT = 'application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png';
const SUPPORT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const SUPPORT_EXTENSION = /\.(pdf|jpe?g|png)$/i;

export const EMPTY_POSTGRADUATE = { degreeType: '', knowledgeArea: '', name: '', isForeign: '', isValidated: '' };

export const degreeTypeOf = (code) => DEGREE_TYPES.find((type) => type.code === code) || null;
export const degreeTypeLabel = (code) => degreeTypeOf(code)?.label || code || '—';
export const knowledgeAreaLabel = (code) => KNOWLEDGE_AREAS.find((area) => area.code === code)?.label || code || '—';

// "  Maestría   en  Estructuras " -> "Maestría en Estructuras", as the server stores it.
export const cleanName = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
// What the server compares: the type and the name without accents nor case, spaces collapsed.
export const nameKey = (degreeType, name) => `${degreeType}|${cleanName(name).normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase()}`;

// The values the form starts with for an existing degree.
export const valuesOf = (item) => ({
  degreeType: item.degreeType || '',
  knowledgeArea: item.knowledgeArea || '',
  name: item.name || '',
  isForeign: item.isForeign === true ? YES : item.isForeign === false ? NO : '',
  isValidated: item.isForeign && item.isValidated !== null && item.isValidated !== undefined
    ? (item.isValidated ? YES : NO) : '',
});

// The support may be chosen once the questions it depends on are answered: right away for a national degree, after
// "¿Está convalidado?" for a foreign one.
export const supportVisible = (values) => values.isForeign === NO
  || (values.isForeign === YES && values.isValidated !== '');

export function supportProblem(file) {
  if (!file) return '';
  if (file.type ? SUPPORT_TYPES.includes(file.type) : SUPPORT_EXTENSION.test(file.name || '')) return '';
  return MESSAGES.file;
}

function nameProblem(values, others) {
  const name = cleanName(values.name);
  if (name.length < NAME_LIMITS.min) return MESSAGES.name;
  if (name.length > NAME_LIMITS.max) return MESSAGES.nameMax;
  if (!values.degreeType) return '';
  const key = nameKey(values.degreeType, name);
  return others.some((item) => nameKey(item.degreeType, item.name) === key) ? MESSAGES.duplicate : '';
}

// Every problem of the form at once, by field ({} when it can be saved). `others`: the degrees of the person other
// than the one being edited, to refuse a repeated type and name before saving.
export function validatePostgraduate(values, file, others = []) {
  const problems = {
    degreeType: values.degreeType ? '' : MESSAGES.degreeType,
    knowledgeArea: values.knowledgeArea ? '' : MESSAGES.knowledgeArea,
    name: nameProblem(values, others),
    isForeign: values.isForeign ? '' : MESSAGES.isForeign,
    isValidated: values.isForeign === YES && !values.isValidated ? MESSAGES.isValidated : '',
    file: supportProblem(file),
  };
  return Object.fromEntries(Object.entries(problems).filter(([, message]) => message));
}

// The fields the server reads (professional-registry-postgraduate-input). `file`: a new support; `removeFile`: drop
// the stored one (edit only).
export function postgraduateForm(version, values, { file = null, removeFile = false } = {}) {
  const form = new FormData();
  form.append('degreeType', values.degreeType);
  form.append('knowledgeArea', values.knowledgeArea);
  form.append('name', cleanName(values.name));
  form.append('isForeign', values.isForeign);
  form.append('isValidated', values.isForeign === YES ? values.isValidated : '');
  form.append('expectedVersion', String(version));
  if (file) form.append('file', file);
  else if (removeFile) form.append('removeFile', 'true');
  return form;
}

export const formatSize = (bytes) => {
  const size = Number(bytes) || 0;
  return size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`;
};
