import { createHash, timingSafeEqual } from "crypto";
import { normalizeEnvValue } from "../trainingGate";

export type AdminLoginDecision =
  | { ok: true }
  | { ok: false; status: 503; error: "admin_unconfigured" }
  | { ok: false; status: 401; error: "unauthorized" };

export type AdminAccessDecision =
  | { ok: true }
  | { ok: false; status: 503; error: "admin_unconfigured"; message: string }
  | { ok: false; status: 401; error: "unauthorized"; message: string };

/**
 * Compare secrets with crypto.timingSafeEqual.
 * Digests are always compared so a length mismatch does not throw or skip the constant-time check.
 * Equal-length secrets are also compared directly.
 */
export function secretsMatch(expected: string, presented: string): boolean {
  const left = Buffer.from(expected, "utf8");
  const right = Buffer.from(presented, "utf8");
  const digestLeft = createHash("sha256").update(left).digest();
  const digestRight = createHash("sha256").update(right).digest();
  const digestMatch = timingSafeEqual(digestLeft, digestRight);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right) && digestMatch;
}

export function adminLoginDecision(configuredSecret: string | undefined, presentedSecret: string | undefined): AdminLoginDecision {
  const configured = normalizeEnvValue(configuredSecret);
  if (!configured) return { ok: false, status: 503, error: "admin_unconfigured" };
  const presented = presentedSecret ?? "";
  if (!presented || !secretsMatch(configured, presented)) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  return { ok: true };
}

/** Missing FOUR_SOH_ADMIN_SECRET refuses access even if a session flag is present. */
export function adminAccessDecision(input: { configuredSecret: string | undefined; sessionOk: boolean }): AdminAccessDecision {
  if (!normalizeEnvValue(input.configuredSecret)) {
    return {
      ok: false,
      status: 503,
      error: "admin_unconfigured",
      message: "Admin login is not configured.",
    };
  }
  if (!input.sessionOk) {
    return {
      ok: false,
      status: 401,
      error: "unauthorized",
      message: "Admin sign-in required.",
    };
  }
  return { ok: true };
}
