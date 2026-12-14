// Strip one RBN receiver ID, preserving long numeric station suffixes.
export function receiverCall(value) {
  return String(value || '').trim().toUpperCase().replace(/-(?:#|U|\d{1,2})$/, '');
}
