/**
 * Standalone Sahra branding.
 *
 * No branding state is fetched from, or accepted from, a parent workspace.
 * Sahra owns its name and icon; the legacy platform badge is always hidden.
 */
const listeners = new Set();

export function brandingHidden() {
  return true;
}

export function brandIdentity() {
  return null;
}

export function brandingKnown() {
  return true;
}

export function onBrandingChange(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function refreshBranding() {
  return Promise.resolve(true);
}

export function brandingSettled() {
  return Promise.resolve(true);
}
