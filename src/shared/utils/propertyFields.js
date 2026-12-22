// The property data (fun_2) keeps a previous and a current value for the address, the
// registration number and the cadastral id. Documents print the current value, or the
// previous one when the current is empty.
const isFilled = (value) => value != null && !['', 'null'].includes(String(value).trim());

export const currentOrPrevious = (current, previous) => {
  if (isFilled(current)) return current;
  return isFilled(previous) ? previous : '';
};

export const propertyAddress = (property) => currentOrPrevious(property?.direccion, property?.direccion_ant);
export const propertyRegistration = (property) => currentOrPrevious(property?.matricula, property?.matricula_anterior);
// The cadastral pair is named the other way around: catastral is the previous id, catastral_2 the current one.
export const propertyCadastral = (property) => currentOrPrevious(property?.catastral_2, property?.catastral);
