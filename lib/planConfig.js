/**
 * Shared, browser-safe billing & plan configuration (single source of truth).
 * Re-exported by lib/entitlements.js for server routes; import directly from
 * here in client components so server-only secrets are never bundled.
 */

export const MAX_INPUT_WORDS = 8000;
export const MAX_INPUT_CHARS = 50000;
export const MIN_SCRIPT_CREDITS = 1.0;

/**
 * Monthly credit allowances per canonical plan key (Option A).
 */
export const PLAN_LIMITS = {
  FREE: 3,
  CREATOR: 30,
  PRO: 150,
};

/**
 * Canonical display labels per plan key.
 */
export const PLAN_LABELS = {
  FREE: "Free",
  CREATOR: "Creator",
  PRO: "Pro",
};

/**
 * Normalize incoming subscription plan identifiers to canonical keys:
 * - "pro*" -> "PRO"
 * - "creator*" or "standard*" -> "CREATOR"
 * - unknown / missing -> "FREE"
 */
export function normalizePlan(planType) {
  if (!planType || typeof planType !== "string") return "FREE";
  const plan = planType.toLowerCase().trim();
  if (
    plan === "pro" ||
    plan === "pro_tier" ||
    plan === "pro-tier" ||
    plan === "pro_creator" ||
    plan === "pro creator"
  ) {
    return "PRO";
  }
  if (
    plan === "creator" ||
    plan === "creator_tier" ||
    plan === "creator-tier" ||
    plan === "standard" ||
    plan === "standard_tier" ||
    plan === "standard-tier"
  ) {
    return "CREATOR";
  }
  return "FREE";
}

/**
 * Return the monthly credit allowance for any plan string.
 */
export function getPlanCredits(planType) {
  return PLAN_LIMITS[normalizePlan(planType)];
}

/**
 * Calculate dynamic credit cost for a given word count and input type.
 * Rounded up to the nearest 0.5 credits.
 *
 *   text:    wordCount / 1000
 *   blog:    wordCount / 1000 × 1.2
 *   youtube: wordCount / 1000 × 1.5
 */
export function calculateCreditCost(wordCount, inputType = "text") {
  if (!wordCount || wordCount <= 0) return 0;
  let raw;
  if (inputType === "blog") {
    raw = (wordCount / 1000) * 1.2;
  } else if (inputType === "youtube") {
    raw = (wordCount / 1000) * 1.5;
  } else {
    raw = wordCount / 1000;
  }
  return Math.ceil(raw / 0.5) * 0.5;
}
