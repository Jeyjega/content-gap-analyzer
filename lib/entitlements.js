import { supabaseAdmin } from "./supabaseServer";
import {
  MAX_INPUT_WORDS,
  MAX_INPUT_CHARS,
  MIN_SCRIPT_CREDITS,
  PLAN_LIMITS,
  PLAN_LABELS,
  normalizePlan,
  getPlanCredits,
  calculateCreditCost,
} from "./planConfig";

export {
  MAX_INPUT_WORDS,
  MAX_INPUT_CHARS,
  MIN_SCRIPT_CREDITS,
  PLAN_LIMITS,
  PLAN_LABELS,
  normalizePlan,
  getPlanCredits,
  calculateCreditCost,
};

/**
 * Get entitlements for a given plan type.
 */
export function getEntitlements(planType) {
  const normalized = normalizePlan(planType);

  return {
    plan: normalized,
    creditLimit: PLAN_LIMITS[normalized],
    featureAccess: {
      priorityProcessing: normalized === "PRO",
      multiPlatformExport: normalized === "CREATOR" || normalized === "PRO",
      advancedScriptStyles: normalized === "PRO",
    },
  };
}

/**
 * Single source of truth for all feature checks.
 */
export function hasEntitlement(userPlan, featureName) {
  const entitlements = getEntitlements(userPlan);
  return !!entitlements.featureAccess[featureName];
}

/**
 * Rolling 30-day expiry from now
 */
function getRollingExpiry() {
  const now = new Date();
  return new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * Fetch the user's current plan from subscriptions table
 */
async function getUserPlan(userId) {
  const { data, error } = await supabaseAdmin
    .from("subscriptions")
    .select("plan, status")
    .eq("user_id", userId)
    .in("status", ["active", "trialing"])
    .maybeSingle();

  if (error || !data) return "free";
  return data.plan ? data.plan.toLowerCase() : "free";
}

/**
 * Fetch current credit usage within the rolling window
 */
async function getCreditUsage(userId) {
  const { data, error } = await supabaseAdmin
    .from("freemium_usage")
    .select("analyses_used, reset_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data) {
    return { creditsUsed: 0, resetAt: null };
  }

  const now = new Date();
  const resetAt = data.reset_at ? new Date(data.reset_at) : new Date(0);

  // Rolling window expired — treat as fresh
  if (now >= resetAt) {
    return { creditsUsed: 0, resetAt: null };
  }

  return {
    creditsUsed: parseFloat(data.analyses_used) || 0,
    resetAt: data.reset_at,
  };
}

/**
 * Atomically increment credit usage using optimistic concurrency control (CAS).
 * Throws on DB failure instead of silently swallowing errors.
 */
export async function incrementUsage(userId, creditAmount = 1) {
  const delta = Number(creditAmount) || 0;
  const maxAttempts = 5;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { data, error: readError } = await supabaseAdmin
      .from("freemium_usage")
      .select("user_id, analyses_used, reset_at")
      .eq("user_id", userId)
      .maybeSingle();

    if (readError) throw readError;

    const now = new Date();

    // No row yet: insert atomically (retry on unique violation 23505)
    if (!data) {
      const resetAtIso = getRollingExpiry();
      const { error: insertError } = await supabaseAdmin
        .from("freemium_usage")
        .insert({
          user_id: userId,
          analyses_used: delta,
          reset_at: resetAtIso,
        });

      if (!insertError) return { analyses_used: delta, reset_at: resetAtIso };
      if (insertError.code === "23505" && attempt < maxAttempts) continue;
      throw insertError;
    }

    const storedUsed = data.analyses_used;
    const storedResetAt = data.reset_at;
    let creditsUsed = parseFloat(storedUsed) || 0;
    let resetAt = storedResetAt ? new Date(storedResetAt) : null;

    if (!resetAt || now >= resetAt) {
      creditsUsed = 0;
      resetAt = new Date(getRollingExpiry());
      console.log(`Credit window reset for user ${userId}, new expiry: ${resetAt.toISOString()}`);
    }

    const newCreditsUsed = Math.round((creditsUsed + delta) * 100) / 100;
    const newResetAtIso = resetAt.toISOString();

    let query = supabaseAdmin
      .from("freemium_usage")
      .update({
        analyses_used: newCreditsUsed,
        reset_at: newResetAtIso,
      })
      .eq("user_id", userId);

    // Match the exact value we read so concurrent writers can't overwrite each other
    if (storedUsed === null || storedUsed === undefined) {
      query = query.is("analyses_used", null);
    } else {
      query = query.eq("analyses_used", storedUsed);
    }

    const { data: updated, error: updateError } = await query.select("user_id, analyses_used, reset_at");
    if (updateError) throw updateError;
    if (updated && updated.length > 0) return updated[0];

    if (attempt === maxAttempts) {
      throw new Error(`Failed to atomically update credit usage for user ${userId} after ${maxAttempts} attempts`);
    }
  }
}

/**
 * Check if user has sufficient credits for an analysis.
 *
 * Returns:
 *   { allowed, creditsUsed, creditsTotal, creditsRemaining, resetAt, error?, code? }
 */
export async function checkEntitlement(userId, creditCost = 1) {
  try {
    const plan = await getUserPlan(userId);
    const entitlements = getEntitlements(plan);
    const totalCredits = entitlements.creditLimit;

    const { creditsUsed, resetAt } = await getCreditUsage(userId);
    const creditsRemaining = Math.max(0, totalCredits - creditsUsed);
    const cost = creditCost === null || creditCost === undefined ? 1 : Number(creditCost);

    if (creditsUsed + cost > totalCredits) {
      return {
        allowed: false,
        reason: "limit_reached",
        creditsUsed,
        creditsTotal: totalCredits,
        creditsRemaining,
        resetAt,
        message: `This analysis requires ${cost} credits. You have ${creditsRemaining.toFixed(1)} credits remaining.`,
        error: `This analysis requires ${cost} credits. You have ${creditsRemaining.toFixed(1)} credits remaining.`,
        code: "TOTAL_LIMIT",
      };
    }

    return {
      allowed: true,
      creditsUsed,
      creditsTotal: totalCredits,
      creditsRemaining,
      resetAt,
    };
  } catch (err) {
    console.error("Entitlement check failed:", err);
    return {
      allowed: false,
      reason: "error",
      message: "Unable to verify usage. Please try again.",
      error: "Unable to verify usage. Please try again.",
    };
  }
}