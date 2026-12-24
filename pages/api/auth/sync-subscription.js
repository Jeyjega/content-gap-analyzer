import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/lib/supabaseServer";
import { PLAN_LIMITS, normalizePlan } from "@/lib/entitlements";

export default async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    // 1. Require authenticated Supabase session (never trust arbitrary user_id/email/tier)
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ error: "Missing Authorization header" });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { global: { headers: { Authorization: authHeader } } }
    );

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const targetUserId = user.id;
    const targetEmail = (user.email || "").toLowerCase().trim();

    console.log(`[Instant Sync] Syncing verified subscription for user: ${targetUserId}`);

    // 2. Look up existing subscription row matching authenticated user_id or verified email
    let query = supabaseAdmin.from("subscriptions").select("*");
    if (targetEmail) {
      query = query.or(`user_id.eq.${targetUserId},customer_email.eq.${targetEmail}`);
    } else {
      query = query.eq("user_id", targetUserId);
    }
    const { data: existingSub, error: lookupError } = await query.maybeSingle();
    if (lookupError) throw lookupError;

    // Do NOT grant active subscriptions or reset credits without verified webhook/Dodo state.
    if (!existingSub) {
      return res.status(200).json({
        success: true,
        synced: false,
        user_id: targetUserId,
        email: targetEmail,
        plan: "free",
        status: "none",
      });
    }

    // 3. If row matched by verified email and isn't linked yet, attach user_id only
    if (!existingSub.user_id && targetUserId) {
      const { error: linkErr } = await supabaseAdmin
        .from("subscriptions")
        .update({ user_id: targetUserId, updated_at: new Date().toISOString() })
        .eq("subscription_id", existingSub.subscription_id);

      if (linkErr) {
        console.warn("[Instant Sync] Failed to link user_id:", linkErr.message);
      }
    }

    const normalizedPlan = normalizePlan(existingSub.plan);
    const plan = normalizedPlan.toLowerCase();
    const creditLimit = PLAN_LIMITS[normalizedPlan];

    return res.status(200).json({
      success: true,
      synced: true,
      user_id: targetUserId,
      email: targetEmail,
      plan,
      credit_limit: creditLimit,
      status: existingSub.status || "unknown",
    });
  } catch (error) {
    console.error("[Instant Sync] Error:", error);
    return res.status(500).json({ error: error.message || "Failed to sync subscription" });
  }
}
