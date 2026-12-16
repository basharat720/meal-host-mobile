/**
 * Version maths for the update prompt — see feature-docs/18-update-prompt.md.
 * Pure, so the rules are easy to check without a device.
 */

/** -1 / 0 / 1 like a comparator; "1.1" equals "1.1.0"; junk parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export type UpdatePrompt = "force" | "suggest" | null;

/**
 * "force" below the minimum version (cannot be dismissed), "suggest" below the
 * latest one unless the customer already dismissed that exact version, else
 * nothing. An unknown installed version never prompts.
 */
export function decideUpdatePrompt(
  installed: string | null | undefined,
  info: { latest_version?: string | null; min_version?: string | null },
  dismissedVersion: string | null,
): UpdatePrompt {
  if (!installed) return null;
  if (info.min_version && compareVersions(installed, info.min_version) < 0) return "force";
  if (
    info.latest_version &&
    compareVersions(installed, info.latest_version) < 0 &&
    dismissedVersion !== info.latest_version
  ) {
    return "suggest";
  }
  return null;
}
