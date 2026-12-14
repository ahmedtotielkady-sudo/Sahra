/**
 * Standalone Sahra mode: never accept authentication tokens from a parent
 * frame or from the Whacka workspace. User sessions must be issued by Sahra.
 */
export function getPlatformToken() {
  return null
}
