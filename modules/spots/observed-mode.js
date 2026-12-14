// Treat structured mode fields as authoritative. Cluster comments are free text:
// conflicting, negated or uncertain reports cannot establish a scoring mode.
export function knownMode(value) {
  const token = String(value || '').trim().toUpperCase();
  return ['', 'UNKNOWN', 'ALL', 'MIXED'].includes(token) ? '' : token;
}

export function observedMode(event) {
  const explicit = knownMode(event?.txMode || event?.tx_mode) || knownMode(event?.mode);
  if (explicit) return explicit;
  const comment = String(event?.comment || '').toUpperCase();
  if (!comment || /\?|\b(?:NO|NOT|QSY|MIXED)\b/.test(comment)) return '';
  const modes = comment.match(/\b(?:CW|SSB|PH|PHONE|USB|LSB|FT8|FT4|RTTY|PSK31|PSK|JT65|MSK144|FM)\b/g);
  return modes && modes.every(mode => mode === modes[0]) ? modes[0] : '';
}
