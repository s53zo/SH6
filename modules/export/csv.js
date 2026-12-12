// CSV quoting alone does not force a spreadsheet cell to be interpreted as text.
function literal(value) {
  const text = String(value ?? '');
  return typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@-])/.test(text) ? "'" + text : text;
}

export function quotedCsvCell(value) {
  return '"' + literal(value).replaceAll('"', '""') + '"';
}

export function csvCell(value) {
  return /[",\r\n]/.test(String(value ?? '')) ? quotedCsvCell(value) : literal(value);
}
