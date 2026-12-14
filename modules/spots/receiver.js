// Canonical keys can themselves end in -U or digits. Never strip them again.
export function receiverKey(value) {
  return String(value || '').trim().toUpperCase();
}

// Apply exactly once to a raw identifier at ingestion.
export function receiverCall(value) {
  return receiverKey(value).replace(/-(?:#|U|\d{1,2})$/, '');
}
