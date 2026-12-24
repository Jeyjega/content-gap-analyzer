import crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabaseServer";
import { PLAN_LABELS } from "@/lib/planConfig";

export const config = {
  api: {
    bodyParser: false,
  },
};

const WEBHOOK_TOLERANCE_SECONDS = 300; // 5 minutes
const SECRET_KEY_RE = /secret|token|signature|api[_-]?key|authorization|password/i;

async function readRawBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function verifyWebhookSignature(rawBody, headers, secret) {
  const webhookId = headers["webhook-id"];
  const webhookTimestamp = headers["webhook-timestamp"];
  const webhookSignature = headers["webhook-signature"];

  if (!webhookId || !webhookTimestamp || !webhookSignature) {
    return { valid: false, reason: "Missing Standard Webhooks signature headers" };
  }

  const ts = Number(webhookTimestamp);
  if (!Number.isFinite(ts)) {
    return { valid: false, reason: "Invalid webhook-timestamp header" };
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - ts) > WEBHOOK_TOLERANCE_SECONDS) {
    return { valid: false, reason: "Webhook timestamp outside allowed tolerance" };
  }

  const cleanedSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const secretBytes = Buffer.from(cleanedSecret, "base64");
  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expected = crypto
    .createHmac("sha256", secretBytes)
    .update(signedContent, "utf8")
    .digest();

  const signatureParts = String(webhookSignature).trim().split(/\s+/);
  for (const part of signatureParts) {
    const [version, sigB64] = part.split(",");
    if (version !== "v1" || !sigB64) continue;
    const provided = Buffer.from(sigB64, "base64");
    if (
      provided.length === expected.length &&
      crypto.timingSafeEqual(provided, expected)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Signature mismatch" };
}

function summarizePayloadShape(value, depth = 0) {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    return depth >= 3 ? `array(${value.length})` : [value.length ? summarizePayloadShape(value[0], depth + 1) : "empty"];
  }
  if (typeof value !== "object") return typeof value;
  if (depth >= 3) return `object(${Object.keys(value).join(", ")})`;

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = SECRET_KEY_RE.test(k) ? "[REDACTED]" : summarizePayloadShape(v, depth + 1);
  }
  return out;
}

function normalizeTimestamp(value) {
  if (value === null || value === undefined || value === "") return null;

  let ms;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    ms = Math.abs(value) < 1e12 ? value * 1000 : value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed);
      if (!Number.isFinite(num)) return null;
      ms = Math.abs(num) < 1e12 ? num * 1000 : num;
    } else {
      ms = Date.parse(trimmed);
    }
  } else {
    return null;
  }

  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const webhookSecret =
    process.env.DODO_PAYMENTS_WEBHOOK_KEY ||
    process.env.DODO_WEBHOOK_SECRET ||
    "";

  if (!webhookSecret) {
    console.error("[Dodo Webhook] Missing DODO_PAYMENTS_WEBHOOK_KEY / DODO_WEBHOOK_SECRET");
    return res.status(500).json({ error: "Webhook signing secret is not configured" });
  }

  try {
    const rawBody = await readRawBody(req);
    const verification = verifyWebhookSignature(rawBody, req.headers, webhookSecret);
    if (!verification.valid) {
      console.warn(`[Dodo Webhook] Rejected invalid signature: ${verification.reason}`);
      return res.status(401).json({ error: "Invalid webhook signature" });
    }

    const payload = rawBody ? JSON.parse(rawBody) : {};
    const data = payload.data || {};
    const eventType = payload.type || payload.event_type || payload.event || "unknown";

    // 1. Log Event Type & Secret-Redacted Payload Shape
    console.log(
      `[Dodo Webhook] Event: "${eventType}" Shape:`,
      JSON.stringify(summarizePayloadShape(payload), null, 2)
    );

    // 2. Extract Customer Email
    const rawEmail =
      data.customer?.email ||
      data.customer_email ||
      data.email ||
      payload.customer?.email ||
      payload.email ||
      "";

    const customerEmail = rawEmail ? rawEmail.toLowerCase().trim() : null;

    // 3. Product ID & Plan Mapping
    const productId =
      data.product_id ||
      payload.product_id ||
      "";

    const rawPlan = (
      data.metadata?.tier ||
      payload.metadata?.tier ||
      data.tier ||
      payload.tier ||
      data.plan ||
      data.product_name ||
      data.product?.name ||
      ""
    ).toLowerCase().trim();

    let plan = PLAN_LABELS.FREE;
    let tier = "free";

    if (productId === "pdt_0NW7p1uWSg1OrN1USkgxw") {
      plan = PLAN_LABELS.PRO;
      tier = "pro";
    } else if (productId === "pdt_0NW7piAJRxvae3C8U4Phr") {
      plan = PLAN_LABELS.CREATOR;
      tier = "creator";
    } else if (rawPlan.includes("pro")) {
      plan = PLAN_LABELS.PRO;
      tier = "pro";
    } else if (
      rawPlan.includes("creator") ||
      rawPlan.includes("standard")
    ) {
      plan = PLAN_LABELS.CREATOR;
      tier = "creator";
    } else {
      console.warn(
        `[Dodo Webhook] Unrecognized plan/product_id (productId="${productId}", rawPlan="${rawPlan}"). Falling back safely to "${PLAN_LABELS.FREE}".`
      );
    }

    const assignedProductId =
      productId ||
      (tier === "pro"
        ? "pdt_0NW7p1uWSg1OrN1USkgxw"
        : tier === "creator"
        ? "pdt_0NW7piAJRxvae3C8U4Phr"
        : null);

    const subscriptionId =
      data.subscription_id ||
      data.id ||
      payload.subscription_id ||
      payload.id ||
      `sub_${Date.now()}`;

    // 4. Extract & Normalize Next Billing Date across candidate paths and formats
    const dataSub = data.subscription && typeof data.subscription === "object" ? data.subscription : {};
    const payloadSub = payload.subscription && typeof payload.subscription === "object" ? payload.subscription : {};

    const billingDateCandidates = [
      ["data.next_billing_date", data.next_billing_date],
      ["data.current_period_end", data.current_period_end],
      ["data.expires_at", data.expires_at],
      ["data.billing_period_end", data.billing_period_end],
      ["data.renews_at", data.renews_at],
      ["data.next_billing_at", data.next_billing_at],
      ["data.subscription.next_billing_date", dataSub.next_billing_date],
      ["data.subscription.current_period_end", dataSub.current_period_end],
      ["data.subscription.expires_at", dataSub.expires_at],
      ["data.subscription.billing_period_end", dataSub.billing_period_end],
      ["data.subscription.renews_at", dataSub.renews_at],
      ["data.subscription.next_billing_at", dataSub.next_billing_at],
      ["subscription.next_billing_date", payloadSub.next_billing_date],
      ["subscription.current_period_end", payloadSub.current_period_end],
      ["subscription.expires_at", payloadSub.expires_at],
      ["subscription.billing_period_end", payloadSub.billing_period_end],
      ["subscription.renews_at", payloadSub.renews_at],
      ["subscription.next_billing_at", payloadSub.next_billing_at],
      ["payload.next_billing_date", payload.next_billing_date],
      ["payload.current_period_end", payload.current_period_end],
      ["payload.expires_at", payload.expires_at],
      ["payload.billing_period_end", payload.billing_period_end],
      ["payload.renews_at", payload.renews_at],
      ["payload.next_billing_at", payload.next_billing_at],
    ];

    let nextBillingDate = null;
    let nextBillingDateSource = null;
    for (const [source, rawValue] of billingDateCandidates) {
      const normalized = normalizeTimestamp(rawValue);
      if (normalized) {
        nextBillingDate = normalized;
        nextBillingDateSource = source;
        break;
      }
    }

    if (!nextBillingDate) {
      console.warn(
        `[Dodo Webhook] next_billing_date missing or invalid for event "${eventType}". payload keys: ${JSON.stringify(Object.keys(payload))}, data keys: ${JSON.stringify(Object.keys(data))}, data.subscription keys: ${JSON.stringify(Object.keys(dataSub))}, subscription keys: ${JSON.stringify(Object.keys(payloadSub))}`
      );
    }

    console.log(
      `[Dodo Webhook] Processing event: "${eventType}", email: "${customerEmail}", plan: "${plan}", subId: "${subscriptionId}", productId: "${assignedProductId}", nextBillingDate: "${nextBillingDate}" (source: ${nextBillingDateSource || "none"})`
    );

    if (!customerEmail) {
      console.warn("[Dodo Webhook] Missing customerEmail");
      return res.status(400).json({
        success: false,
        error: "customer_email is required and cannot be NULL",
      });
    }

    // 5. Lookup Supabase Auth User ID matching customerEmail
    let userId = null;
    const { data: usersList, error: listError } =
      await supabaseAdmin.auth.admin.listUsers();

    if (listError) {
      console.error("Supabase Error (listUsers):", listError);
      throw listError;
    }

    if (usersList?.users) {
      const foundUser = usersList.users.find(
        (u) => u.email?.toLowerCase() === customerEmail
      );
      if (foundUser) {
        userId = foundUser.id;
        console.log(`[Dodo Webhook] Found auth user_id: ${userId}`);
      }
    }

    // 6. Check existing subscription before upsert so we only reset credits on true activation/renewal
    const { data: existingSub, error: existingSubError } = await supabaseAdmin
      .from("subscriptions")
      .select("subscription_id, status, next_billing_date")
      .eq("subscription_id", subscriptionId)
      .maybeSingle();

    if (existingSubError) {
      console.error("Supabase Error (existing subscription lookup):", existingSubError);
      throw existingSubError;
    }

    const subPayload = {
      subscription_id: subscriptionId,
      customer_email: customerEmail,
      plan: plan,
      status: "active",
      updated_at: new Date().toISOString(),
    };

    if (assignedProductId) {
      subPayload.product_id = assignedProductId;
    }

    if (nextBillingDate) {
      subPayload.next_billing_date = nextBillingDate;
    }

    if (userId) {
      subPayload.user_id = userId;
    }

    const { data: subData, error: subError } = await supabaseAdmin
      .from("subscriptions")
      .upsert(subPayload, { onConflict: "subscription_id" });

    if (subError) {
      console.error("Supabase Error (subscriptions upsert):", subError);
      throw subError;
    }

    console.log(`[Dodo Webhook] Subscriptions upsert successful for ${customerEmail}`);

    // 7. Reset freemium_usage ONLY on verified initial activation or renewal with a new billing date
    const normalizedEvent = String(eventType || "").toLowerCase().trim();
    const isInitialActivation =
      normalizedEvent === "subscription.active" &&
      (!existingSub || existingSub.status !== "active");
    const isNewRenewal =
      normalizedEvent === "subscription.renewed" &&
      (!existingSub?.next_billing_date ||
        (nextBillingDate && nextBillingDate !== existingSub.next_billing_date));

    if (userId && (isInitialActivation || isNewRenewal)) {
      const expiry = nextBillingDate
        ? new Date(nextBillingDate)
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      const { data: usageData, error: usageError } = await supabaseAdmin
        .from("freemium_usage")
        .upsert(
          {
            user_id: userId,
            analyses_used: 0,
            reset_at: expiry.toISOString(),
          },
          { onConflict: "user_id" }
        );

      if (usageError) {
        console.error("Supabase Error (freemium_usage upsert):", usageError);
        throw usageError;
      }

      console.log(`[Dodo Webhook] Credit reset successful for user ${userId} (event: ${eventType})`);
    } else if (userId) {
      console.log(
        `[Dodo Webhook] Skipping credit reset for user ${userId} (event: ${eventType}, existingStatus: ${existingSub?.status || "none"})`
      );
    }

    // 8. Return Success
    return res.status(200).json({
      success: true,
      updated: customerEmail,
      plan: plan,
      subscription_id: subscriptionId,
      product_id: assignedProductId,
      next_billing_date: nextBillingDate,
    });
  } catch (error) {
    console.error("Fatal Webhook Error:", error);
    return res.status(500).json({
      success: false,
      error: error.message || error,
    });
  }
}