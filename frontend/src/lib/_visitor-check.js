/**
 * Standalone Sahra mode.
 *
 * The old visitor challenge was hosted by Whacka and required its iframe,
 * cookies, endpoint and pass headers. Sahra does not use that service.
 * Keep the wrapper API for existing callers, but send each request once
 * without a platform challenge.
 */
export const CALL_WAIT_MS = 0;
export const CHECK_LIFE_MS = 0;
export const TAP_WAIT_MS = 0;
export const CHECK_REST_MS = 0;
export const CHECK_REST_MOST_MS = 0;

export function visitorPassHeaders() {
  return {};
}

export function obtainVisitorPass() {
  return Promise.resolve(null);
}

export async function withVisitorCheck(send) {
  return send({});
}
