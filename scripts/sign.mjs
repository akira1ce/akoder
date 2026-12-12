import { signAsync } from "@electron/osx-sign"

/**
 * electron-builder signs with `--timestamp`, which asks Apple's timestamp server about every single
 * file in the bundle. Those requests stall on some networks (observed here: `codesign` sitting on
 * `v8_context_snapshot.arm64.bin` with no CPU for minutes), and a timestamp only matters for a
 * Developer ID signature that has to stay valid after its certificate expires. A local Apple
 * Development build does not need one, so sign with `--timestamp=none` and keep the build offline.
 * Remove this hook (and `mac.sign`) once a Developer ID certificate and notarization are in use.
 */
export default async function sign(options) {
  return signAsync({ ...options, timestamp: "none" })
}
