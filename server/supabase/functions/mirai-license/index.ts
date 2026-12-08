// MIRAI license service — Supabase Edge Function entry. All logic is in core.js (tested in Node).
//
// Secrets (supabase secrets set ...):
//   NEXTPAY_CLIENT_ID / NEXTPAY_CLIENT_SECRET / NEXTPAY_ACCOUNT_ID   the account that receives the ₱499
//   MIRAI_SIGNING_JWK          private ECDSA P-256 JWK (secrets/mirai-signing-key.json) — signs activations
//   RESEND_API_KEY, MIRAI_EMAIL_FROM   e.g. "MIRAI <license@yourdomain.com>" (domain verified in Resend)
//   MIRAI_SITE_URL, MIRAI_APP_URL, MIRAI_SUPPORT_EMAIL, MIRAI_ALLOWED_ORIGINS (comma list)
//   MIRAI_PRICE_CENTAVOS (default 49900), MIRAI_SELF_MOVES (default 0: a key never moves by itself; support frees it — see sql/mirai-license-setup.sql)
import { NextPayClient } from "../_shared/nextpay.ts";
import { createService, HttpError, makeSigner, restDb, restRate, resendMailer } from "./core.js";

const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const ORIGINS = env("MIRAI_ALLOWED_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean);

let svc: ReturnType<typeof createService> | null = null;
async function service() {
    if (svc) return svc;
    const np = NextPayClient.fromEnv();
    const account = NextPayClient.accountIdFromEnv();
    svc = createService({
        db: restDb(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")),
        rate: restRate(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY")),
        payments: {
            create: (a: { externalId: string; amountCentavos: number; expiresInSeconds: number; metadata: Record<string, unknown> }) =>
                np.createPaymentIntent({ accountId: account, ...a }),
            get: (id: string) => np.getPaymentIntent(id),
        },
        // Refunds go out over InstaPay to the buyer's own GCash/bank (see core.js refundConfirm).
        payouts: {
            banks: async () => (await np.listReceivingInstitutions()).filter((b) => b.instapay).map((b) => ({ code: b.code, name: b.name })),
            send: (a: { externalId: string; amountCentavos: number; bankCode: string; accountName: string; accountNumber: string; memo?: string }) =>
                np.createRefundPayout({ sourceAccountId: account, amountCents: a.amountCentavos, externalId: a.externalId,
                    bankCode: a.bankCode, accountName: a.accountName, accountNumber: a.accountNumber, memo: a.memo }),
        },
        mailer: env("RESEND_API_KEY")
            ? resendMailer(env("RESEND_API_KEY"), env("MIRAI_EMAIL_FROM", "MIRAI <onboarding@resend.dev>"))
            : { send: async () => { throw new Error("RESEND_API_KEY is not set"); } },
        sign: await makeSigner(env("MIRAI_SIGNING_JWK")),
        config: {
            priceCentavos: Number(env("MIRAI_PRICE_CENTAVOS", "49900")) || 49900,
            maxTransfers: Math.max(0, Math.floor(Number(env("MIRAI_SELF_MOVES", "0")) || 0)),
            refundFeeCentavos: 15000,   // ₱150 cancellation fee (shown on the site before purchase)
            refundDays: 30,
            siteUrl: env("MIRAI_SITE_URL", "https://mirai.example/"),
            appUrl: env("MIRAI_APP_URL", "https://mirai.example/app/"),
            supportEmail: env("MIRAI_SUPPORT_EMAIL", "support@mirai.example"),
        },
    });
    return svc;
}

function cors(req: Request, action: string): Record<string, string> {
    const o = req.headers.get("Origin") ?? "";
    // The installed/downloaded app may run from file:// (Origin "null") — only activation needs that.
    const ok = ORIGINS.includes(o) || (o === "null" && (action === "activate" || action === "status"));
    return ok ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS", Vary: "Origin" } : { Vary: "Origin" };
}

Deno.serve(async (req) => {
    const action = new URL(req.url).searchParams.get("action") ?? "";
    const h = { ...cors(req, action), "Content-Type": "application/json" };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (req.method !== "POST") return new Response(JSON.stringify({ error: "method" }), { status: 405, headers: h });
    try {
        const raw = await req.text();
        if (raw.length > 8192) return new Response(JSON.stringify({ error: "too_big" }), { status: 413, headers: h });
        let body: unknown = {};
        try { body = raw ? JSON.parse(raw) : {}; } catch { body = {}; }
        if (!body || typeof body !== "object" || Array.isArray(body)) body = {};
        const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
        const out = await (await service()).handle(action, body, { ip });
        return new Response(JSON.stringify(out), { status: 200, headers: h });
    } catch (e) {
        const he = e instanceof HttpError ? e : null;
        if (!he) console.error("[mirai-license]", action, e);
        return new Response(JSON.stringify({ error: he ? he.code : "server", message: he ? he.message : "Something went wrong. Please try again." }), { status: he ? he.status : 500, headers: h });
    }
});
