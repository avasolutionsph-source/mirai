// =====================================================================
// NextPay Partners API v2 — Deno port para sa Supabase Edge Functions
// =====================================================================
// Port ng napatunayang client sa
//   AvaSpaCentral/nextpay-kit/reference/nextpayClient.ts  (Netlify/Node)
//
// ⚠️ ANG HUGIS NG REQUEST ANG NAPATUNAYAN. Huwag siyang baguhin.
//    Ang bawat field, ang pangalan ng bawat header, at ang `PHP/2` na
//    currency ay tugma sa `reference/partners-api-v2.openapi.json`.
//    Na-verify laban sa spec noong 2026-08-08.
//
// ANG IPINALIT PARA SA DENO (ito lang, walang iba):
//   Buffer.from(s).toString('base64')  →  base64 mula sa TextEncoder + btoa
//   process.env.X                      →  Deno.env.get('X')
//   (global na ang `fetch` sa dalawa, kaya hindi siya nagbago)
//
// ANG IDINAGDAG (hindi humahawak sa hugis ng request):
//   • lokal na validation — nagiging malinaw na error ang isang 422
//   • timeout — hindi dapat maubos ng nakabitin na gateway ang buong invocation
//   • `retryable` sa error — para masabi ng caller na "subukan ulit mamaya"
//   • sandbox guard sa `simulatePayment()`
//
// 🔴 WALANG NAKA-HARDCODE NA SUSI DITO — kahit sandbox. Nasa `Deno.env`.
//    Itakda sila sa: supabase secrets set NEXTPAY_CLIENT_ID=... etc.
// =====================================================================

const DEFAULT_BASE_URL = "https://api.partners.nextpay.world";

// Ang gateway ay nasa labas ng ating kontrol. Ang Edge Function ay may sariling
// wall clock — kapag nakabitin ang NextPay, gusto nating mamatay ang fetch nang
// mas maaga kaysa sa invocation, para may maisagot pa tayo sa customer.
const DEFAULT_TIMEOUT_MS = 15_000;

export interface CreatePaymentIntentArgs {
    accountId: string;
    externalId: string;
    amountCentavos: number;
    expiresInSeconds?: number;
    metadata?: Record<string, unknown>;
}

export interface PaymentIntentResult {
    id: string;
    status: string; // pending | succeeded | failed | canceled | expired
    amountCentavos: number;
    expiresAt: string | null;
    instrumentId: string | null;
    qrString: string | null;       // EMVCo QRPh string (tayo ang magre-render)
    qrImageDataUrl: string | null; // handa nang data: PNG, kung binigay
}

export class NextPayError extends Error {
    readonly statusCode: number;
    readonly body?: unknown;
    /**
     * true = panig nila ang sira, hindi ang request natin.
     * Dito nakasandal ang "subukan ulit mamaya" na mensahe sa customer.
     * Noong 2026-08-07 15:30 UTC ay bumagsak ang QRPh issuance sa LAHAT ng
     * account nila — 500 pagkatapos ng validation. Hindi iyon bug natin.
     * statusCode 0 = timeout o network, hindi man lang nakarating.
     */
    readonly retryable: boolean;

    constructor(message: string, statusCode: number, body?: unknown) {
        super(message);
        this.name = "NextPayError";
        this.statusCode = statusCode;
        this.body = body;
        this.retryable = statusCode === 0 || statusCode === 429 || statusCode >= 500;
    }
}

/** Basic auth. Sa Node ay `Buffer`; dito ay UTF-8 bytes → latin1 → btoa. */
function basicAuth(clientId: string, clientSecret: string): string {
    const bytes = new TextEncoder().encode(`${clientId}:${clientSecret}`);
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    return "Basic " + btoa(binary);
}

export class NextPayClient {
    private readonly authHeader: string;
    private readonly baseUrl: string;
    private readonly timeoutMs: number;
    /** Hindi lihim ang prefix ng key — `pk_test_` o `pk_live_` lang siya. */
    readonly isSandbox: boolean;

    constructor(
        clientId: string,
        clientSecret: string,
        baseUrl: string = DEFAULT_BASE_URL,
        timeoutMs: number = DEFAULT_TIMEOUT_MS,
    ) {
        if (!clientId || !clientSecret) {
            throw new Error("NextPayClient: kailangan ang clientId at clientSecret");
        }
        // Ang `ck_...` na dashboard key ay 401 dito — guide §3. Sabihin natin
        // ngayon pa lang, imbes na sa isang nakalilitong 401 mamaya.
        if (!/^pk_(test|live)_/.test(clientId)) {
            throw new Error(
                "NextPayClient: dapat `pk_test_` o `pk_live_` ang client ID. " +
                "Ang dashboard na `ck_...` key ay hindi gumagana sa Partners API.",
            );
        }
        this.authHeader = basicAuth(clientId, clientSecret);
        this.baseUrl = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
        this.timeoutMs = timeoutMs;
        this.isSandbox = clientId.startsWith("pk_test_");
    }

    /**
     * Basahin ang config sa environment. Walang default para sa susi — kung
     * wala siya, mag-throw tayo; huwag tayong tahimik na tumuloy nang walang auth.
     *
     *   NEXTPAY_CLIENT_ID      pk_test_... / pk_live_...   🔴 lihim
     *   NEXTPAY_CLIENT_SECRET  ...                         🔴 lihim
     *   NEXTPAY_BASE_URL       (opsyonal, may default)
     *   NEXTPAY_TIMEOUT_MS     (opsyonal, may default)
     */
    static fromEnv(): NextPayClient {
        const id = Deno.env.get("NEXTPAY_CLIENT_ID") ?? "";
        const secret = Deno.env.get("NEXTPAY_CLIENT_SECRET") ?? "";
        if (!id || !secret) {
            throw new Error(
                "Walang NEXTPAY_CLIENT_ID / NEXTPAY_CLIENT_SECRET sa environment. " +
                "Itakda sila sa: supabase secrets set NEXTPAY_CLIENT_ID=...",
            );
        }
        const timeout = Number(Deno.env.get("NEXTPAY_TIMEOUT_MS") ?? "") || DEFAULT_TIMEOUT_MS;
        return new NextPayClient(id, secret, Deno.env.get("NEXTPAY_BASE_URL") ?? DEFAULT_BASE_URL, timeout);
    }

    /**
     * Hindi lihim ang `account_id` (guide §3) — ligtas siya sa config.
     * Hiwalay siya sa client dahil isa siyang argument ng bawat create, hindi
     * bahagi ng auth: ang parehong susi ay makakagawa para sa alinmang produkto.
     */
    static accountIdFromEnv(): string {
        const acct = Deno.env.get("NEXTPAY_ACCOUNT_ID") ?? "";
        if (!acct) throw new Error("Walang NEXTPAY_ACCOUNT_ID sa environment.");
        return acct;
    }

    async createPaymentIntent(args: CreatePaymentIntentArgs): Promise<PaymentIntentResult> {
        // Lokal na validation. Tinatanggihan ng NextPay ang mga ito nang 422 —
        // pero mas madaling basahin ang error dito kaysa sa sagot nila.
        if (!args.accountId) throw new Error("createPaymentIntent: kailangan ang accountId");
        // Ganito talaga ang pattern sa spec: `^[a-zA-Z0-9_\-\.]+$`. Ang uuid at
        // ang `sub-<uuid>` ay pumapasa; ang email o may-espasyong string ay hindi.
        if (!/^[a-zA-Z0-9_\-.]+$/.test(args.externalId ?? "")) {
            throw new Error(
                `createPaymentIntent: bawal ang externalId ${JSON.stringify(args.externalId)} — ` +
                "letra, numero, `_`, `-`, `.` lang ang pinapayagan",
            );
        }
        if (!Number.isInteger(args.amountCentavos) || args.amountCentavos <= 0) {
            throw new Error(
                `createPaymentIntent: dapat buong sentimo ang amount, nakuha: ${args.amountCentavos}. ` +
                "₱1,500 ay 150000, hindi 1500.",
            );
        }
        const ttl = args.expiresInSeconds ?? 900;
        if (!Number.isInteger(ttl) || ttl < 120 || ttl > 1800) {
            throw new Error(`createPaymentIntent: 120–1800 lang ang expiresInSeconds, nakuha: ${ttl}`);
        }

        const body = {
            account_id: args.accountId,
            external_id: args.externalId,
            amount: args.amountCentavos,
            currency: "PHP/2",
            expires_in_seconds: ttl,
            payment_instrument_options: { method_type: "qrph_p2m_reference", method_provider: "automatic" },
            ...(args.metadata ? { metadata: args.metadata } : {}),
        };
        const data = await this.request("POST", "/v2/payment-intents", {
            body,
            // Pareho sa napatunayang client. Ang parehong externalId ay
            // nagbabalik ng parehong intent imbes na gumawa ng pangalawa.
            idempotencyKey: `pi-${args.externalId}`,
        });
        return normalizeIntent(data);
    }

    /**
     * ITO ANG PINAGMUMULAN NG KATOTOHANAN. Pagkatapos magbayad ng customer ay
     * nananatili pang `pending` nang ~15 segundo — kaya i-poll, huwag sumuko sa
     * unang `pending`. Walang webhook kapag nag-expire, kaya ganito rin
     * nalalaman ang expiry (spec: `expires_at`).
     */
    async getPaymentIntent(id: string): Promise<PaymentIntentResult> {
        if (!id) throw new Error("getPaymentIntent: kailangan ang id");
        const data = await this.request(
            "GET",
            `/v2/payment-intents/${encodeURIComponent(id)}?include_payment_instrument=true`,
        );
        return normalizeIntent(data);
    }

    /** Para sa go-live check: buhay na intent → cancel. Walang perang gumagalaw. */
    // =================================================================
    // PAGLABAS NG PERA — idinagdag 2026-08-22
    // =================================================================
    // Napatunayan laban sa LIVE bago isulat: ₱20 → PNB, `succeeded`,
    // reference 202623400060133. Hindi kailangan ang dashboard wallet at
    // hindi kailangan ang bayad na plan — diretso sa bangko ang API.

    /** Ang magagamit na balanse, sa sentimo. */
    async getAccountBalance(accountId: string): Promise<number> {
        if (!accountId) throw new Error("getAccountBalance: kailangan ang accountId");
        const d = await this.request("GET", `/v2/accounts/${encodeURIComponent(accountId)}/balances`);
        const avail = (d.available_balance as Record<string, unknown> | undefined) ?? {};
        const php = (avail.PHP as Record<string, unknown> | undefined) ?? {};
        return Number(php.amount_cents ?? 0);
    }

    /**
     * Ang settlement account ng merchant — kung SAAN lalabas ang pera.
     *
     * ⚠️ MAGKAIBA ANG HUGIS NG PAGSULAT AT NG PAGBASA. Ang `PATCH` ay
     *    tumatanggap ng NAKA-NEST na `settlement_account`, pero PATAG ang
     *    ibinabalik ng `GET`: `bank_account_name`, `bank_account_number`,
     *    `bank_code_instapay`, `bank_code_pesonet`. Ganoon din ang
     *    `legal_name` → `legal_entity`.
     *
     *    Nalinlang ako nito noong 2026-08-22: hinanap ko ang
     *    `settlement_account` sa sagot at "wala" ang konklusyon ko para sa
     *    LAHAT ng merchant — kasama ang isang alam kong naitakda. Halos
     *    naiulat ko iyon bilang nawalang datos.
     */
    async getMerchantSettlement(merchantId: string): Promise<{
        bank_account_name: string | null;
        bank_account_number: string | null;
        bank_code_instapay: string | null;
        bank_code_pesonet: string | null;
    }> {
        if (!merchantId) throw new Error("getMerchantSettlement: kailangan ang merchantId");
        const d = await this.request("GET", `/v2/merchants/${encodeURIComponent(merchantId)}`);
        return {
            bank_account_name: (d.bank_account_name as string) ?? null,
            bank_account_number: (d.bank_account_number as string) ?? null,
            bank_code_instapay: (d.bank_code_instapay as string) ?? null,
            bank_code_pesonet: (d.bank_code_pesonet as string) ?? null,
        };
    }

    /**
     * Ang listahan ng mga bangko at e-wallet na kayang abutin.
     *
     * Ito ang TANGING pinagmumulan ng `bank_code`. Ang code na galing sa
     * keyboard ay hindi nag-e-error — tinatanggap siya, tapos ang pera ay
     * pumupunta sa kawalan o tumatanggi ang riles pagkatapos ng ilang araw.
     *
     * Ang sagot ay `{institutions: {SWIFT: {...}}}` — isang OBJECT na
     * naka-susi sa SWIFT, hindi isang array.
     */
    async listReceivingInstitutions(): Promise<Array<{
        code: string;
        name: string;
        instapay: boolean;
        pesonet: boolean;
    }>> {
        const d = await this.request("GET", "/v2/receiving_institutions");
        const inst = ((d as Record<string, unknown>).institutions ?? {}) as Record<string, Record<string, unknown>>;
        return Object.entries(inst).map(([code, v]) => {
            const rails = (v.settlement_rail ?? {}) as Record<string, unknown>;
            return {
                code,
                name: String(v.display_name ?? v.full_name ?? code),
                instapay: !!rails.INSTAPAY,
                pesonet: !!rails.PESONET,
            };
        }).sort((a, b) => a.name.localeCompare(b.name));
    }

    /**
     * Palitan ang settlement account ng merchant — ANG DESTINASYON NG PERA.
     *
     * 🔴 ITO ANG PINAKAMAPANGANIB NA METHOD SA FILE NA ITO. Ang matagumpay
     *    na tawag dito ay nangangahulugang ang SUSUNOD na payout — at ang
     *    lahat pagkatapos — ay pupunta sa bagong account. Walang hihingin
     *    pang kumpirmasyon ang NextPay.
     *
     *    Ang tumatawag ang may pananagutan sa pagpapatunay: may-ari,
     *    password, at code na galing sa `listReceivingInstitutions`.
     *
     * ⚠️ NESTED ANG SULAT, PATAG ANG BASA. Ang `PATCH` ay tumatanggap ng
     *    `settlement_account: {...}`; ang `GET` ay nagbabalik ng
     *    `bank_account_name`, `bank_account_number`, … sa ugat. Ang
     *    paghahanap ng hugis-sulat sa basa ay nagbunga ng maling
     *    konklusyon noong 2026-08-22 na nawala ang settlement ng LAHAT ng
     *    merchant. Hindi nawala — mali lang ang tiningnan.
     */
    async setMerchantSettlement(merchantId: string, acct: {
        bankAccountName: string;
        bankAccountNumber: string;
        bankCodeInstapay?: string | null;
        bankCodePesonet?: string | null;
        preferredRail?: "instapay" | "pesonet";
    }): Promise<void> {
        if (!merchantId) throw new Error("setMerchantSettlement: kailangan ang merchantId");
        if (!acct.bankAccountName || !acct.bankAccountNumber) {
            throw new Error("setMerchantSettlement: kailangan ang pangalan at numero");
        }
        if (!acct.bankCodeInstapay && !acct.bankCodePesonet) {
            throw new Error("setMerchantSettlement: kailangan ng kahit isang riles");
        }
        await this.request("PATCH", `/v2/merchants/${encodeURIComponent(merchantId)}`, {
            body: {
                settlement_account: {
                    bank_account_name: acct.bankAccountName,
                    bank_account_number: acct.bankAccountNumber,
                    ...(acct.bankCodeInstapay ? { bank_code_instapay: acct.bankCodeInstapay } : {}),
                    ...(acct.bankCodePesonet ? { bank_code_pesonet: acct.bankCodePesonet } : {}),
                },
                preferred_settlement_rail: acct.preferredRail
                    ?? (acct.bankCodeInstapay ? "instapay" : "pesonet"),
            },
        });
    }

    /**
     * Ang KASAYSAYAN ng paglabas ng pera ng isang account.
     *
     * 🔴 ANG GATEWAY ANG TALAAN, HINDI ANG APP. Ang `logActivity()` ay
     *    nakasulat sa `appData` — nawawala siya kapag napalitan ang device,
     *    hindi siya nakikita ng may-ari kung ibang tablet ang gumamit, at
     *    hindi niya alam kung natuloy ba talaga ang padala. Ito ang totoong
     *    tala: bawat paglabas na nangyari kailanman, kasama ang ESTADO.
     *
     * Ang sagot ay may pahina (`{data, total_count, page, page_size}`), hindi
     * hubad na array — ang `?? []` sa hubad na `d` ay tahimik na magbibigay
     * ng walang laman na kasaysayan.
     */
    // ANG LEDGER NG ACCOUNT — dito nakatala ang bawat pasok, labas, at ang
    // collection/service fee ng NextPay kada transaksyon (docs/15: ang fee
    // rate ay wala sa kahit anong file; ang postings ang nagsasabi). HILAW
    // ang balik nang sinasadya — hindi pa natin kilala ang eksaktong hugis;
    // ang cafe-pay ang nagpapatag at nagmamaskara bago iabot sa may-ari.
    async listPostings(accountId: string, limit = 50): Promise<Array<Record<string, unknown>>> {
        if (!accountId) throw new Error("listPostings: kailangan ang accountId");
        const n = Math.min(Math.max(1, Math.trunc(limit)), 100);
        const d = await this.request("GET", `/v2/accounts/${encodeURIComponent(accountId)}/postings?limit=${n}`);
        const rows = Array.isArray((d as Record<string, unknown>).data)
            ? (d as Record<string, unknown>).data as Record<string, unknown>[]
            : [];
        return rows;
    }

    // LAHAT ng postings (ledger) — pina-page para sa buong kasaysayan ng
    // pumasok/lumabas/fee, hindi lang ang unang 50 (2026-09-21, "money in"
    // history). Dedup by id kapag may id; may safe stops laban sa infinite loop.
    async listAllPostings(accountId: string, hardMax = 3000): Promise<Array<Record<string, unknown>>> {
        if (!accountId) throw new Error("listAllPostings: kailangan ang accountId");
        const pageSize = 100;
        const seen = new Set<string>();
        const all: Array<Record<string, unknown>> = [];
        for (let page = 1; page <= 120; page++) {
            const d = await this.request(
                "GET",
                `/v2/accounts/${encodeURIComponent(accountId)}/postings?limit=${pageSize}&page=${page}`,
            ) as Record<string, unknown>;
            const rows = Array.isArray(d.data) ? d.data as Record<string, unknown>[] : [];
            if (!rows.length) break;
            let added = 0;
            for (const r of rows) {
                const id = r && r.id != null ? String(r.id) : "";
                if (id) { if (seen.has(id)) continue; seen.add(id); }
                all.push(r);
                added++;
            }
            const total = Number(d.total_count) || 0;
            // ⚠️ HUWAG hum. sa `rows.length < pageSize` — nagbabalik ang NextPay
            // ng SARILING page size (mas maliit sa hiniling na 100), kaya iyon ay
            // huminto agad pagkatapos ng unang page. Ang `added === 0` (dedup) ang
            // tunay na hinto — sinasagip niya ang API na hindi sumusunod sa `page`.
            if (added === 0) break;
            if (total > 0 && all.length >= total) break;
            if (all.length >= hardMax) break;
        }
        return all;
    }

    async listPayoutRequests(accountId: string, limit = 25): Promise<Array<{
        id: string;
        created_at: string;
        status: string;
        amount_cents: number;
        bank_account_name: string | null;
        bank_account_number: string | null;
        settlement_rail: string | null;
    }>> {
        if (!accountId) throw new Error("listPayoutRequests: kailangan ang accountId");
        const n = Math.min(Math.max(1, Math.trunc(limit)), 100);
        const d = await this.request(
            "GET",
            `/v2/payout-requests?source_account_id=${encodeURIComponent(accountId)}&limit=${n}`,
        );
        const rows = Array.isArray((d as Record<string, unknown>).data)
            ? (d as Record<string, unknown>).data as Record<string, unknown>[]
            : [];
        return rows.map((r) => ({
            id: String(r.id ?? ""),
            created_at: String(r.created_at ?? ""),
            status: String(r.status ?? ""),
            amount_cents: Number(r.amount_cents ?? 0),
            bank_account_name: (r.bank_account_name as string) ?? null,
            // ⚠️ BUONG numero ito. Ang `cafe-pay` ang nagtatakip bago siya
            //    umalis papunta sa browser — huwag siyang ipadala nang hubad.
            bank_account_number: (r.bank_account_number as string) ?? null,
            settlement_rail: (r.settlement_rail as string) ?? null,
        }));
    }

    /**
     * LAHAT ng payout request — pina-page para makita ang BUONG kasaysayan,
     * hindi lang ang unang 25 (2026-09-21, hiling ng may-ari na "see all
     * withdrawals"). Naka-dedup ayon sa `id`, at may mga ligtas na hinto para
     * HINDI mag-infinite loop kung hindi sinusunod ng API ang `page` (kapag
     * walang bagong hilera -> tigil). Hard cap din para hindi tumakbo nang
     * walang hanggan. GET lang — walang perang gumagalaw dito.
     */
    async listAllPayoutRequests(accountId: string, hardMax = 1000): Promise<Array<{
        id: string;
        created_at: string;
        status: string;
        amount_cents: number;
        bank_account_name: string | null;
        bank_account_number: string | null;
        settlement_rail: string | null;
    }>> {
        if (!accountId) throw new Error("listAllPayoutRequests: kailangan ang accountId");
        const pageSize = 100;
        const byId = new Map<string, {
            id: string; created_at: string; status: string; amount_cents: number;
            bank_account_name: string | null; bank_account_number: string | null; settlement_rail: string | null;
        }>();
        for (let page = 1; page <= 60; page++) {
            const d = await this.request(
                "GET",
                `/v2/payout-requests?source_account_id=${encodeURIComponent(accountId)}&limit=${pageSize}&page=${page}`,
            ) as Record<string, unknown>;
            const rows = Array.isArray(d.data) ? d.data as Record<string, unknown>[] : [];
            if (!rows.length) break;
            let added = 0;
            for (const r of rows) {
                const id = String(r.id ?? "");
                if (!id || byId.has(id)) continue;
                byId.set(id, {
                    id,
                    created_at: String(r.created_at ?? ""),
                    status: String(r.status ?? ""),
                    amount_cents: Number(r.amount_cents ?? 0),
                    bank_account_name: (r.bank_account_name as string) ?? null,
                    bank_account_number: (r.bank_account_number as string) ?? null,
                    settlement_rail: (r.settlement_rail as string) ?? null,
                });
                added++;
            }
            const total = Number(d.total_count) || 0;
            // Ligtas na hinto: walang bagong hilera (baka `page` ay hindi
            // sinusunod ng API — sinasagip ito ng dedup), kompleto na, o cap.
            // HUWAG hum. sa `rows.length < pageSize` — mas maliit ang page size
            // ng API kaysa hiniling, kaya iyon ay huminto nang maaga.
            if (added === 0) break;
            if (total > 0 && byId.size >= total) break;
            if (byId.size >= hardMax) break;
        }
        return [...byId.values()];
    }

    /**
     * Maglabas ng pera papunta sa settlement account ng MERCHANT.
     *
     * 🔴 SADYANG WALANG `settlement_account` SA BODY. Opsyonal siya sa API,
     *    at kapag wala ay bumabagsak sa merchant record. Iyon ang gusto
     *    natin: ang destinasyon ay HINDI kailanman maipapasa ng tumatawag.
     *    Kung idagdag siya rito balang-araw, ang sinumang makatawag nito ay
     *    makakapagpadala ng buong balanse kung saan niya gusto.
     *
     * `status: "published"` ang nagpapatakbo. Ang `"draft"` ay nagagawa pero
     * WALANG PATCH sa API para siya i-publish — patay na dulo siya.
     */
    async createPayoutRequest(args: {
        sourceAccountId: string;
        amountCents: number;
        rail: "instapay" | "pesonet";
        externalId: string;
        label?: string;
        memo?: string;
        /** 🔴 0.2% NG AVA: ang 0.2% ng AVA (`partner_payout_fee`). Wala o 0 = walang ipinapadala. */
        partnerFee?: { amountCents: number; destinationAccountId: string } | null;
        /** 🔴 0.2% NG AVA: ang tatak ng kuwenta ng 0.2% (checkpoint). Wala = walang ipinapadala. */
        description?: string | null;
    }): Promise<{ id: string; status: string; amountCents: number }> {
        if (!args.sourceAccountId) throw new Error("createPayoutRequest: kailangan ang sourceAccountId");
        if (!Number.isInteger(args.amountCents) || args.amountCents <= 0) {
            throw new Error(`createPayoutRequest: dapat buong sentimo, nakuha: ${args.amountCents}`);
        }
        if (!/^[a-zA-Z0-9_\-.]+$/.test(args.externalId ?? "")) {
            throw new Error("createPayoutRequest: bawal ang hugis ng externalId");
        }
        // 🔴 0.2% NG AVA: ang 0.2% ng AVA ay HINDI kailanman nagpapabagsak ng withdraw. Ang sirang partner
        //    fee o description ay INAALIS (maingay na log), at tuloy ang payout nang wala ito (pf 0).
        let pf = args.partnerFee ?? null;
        if (pf && (!Number.isSafeInteger(pf.amountCents) || pf.amountCents < 0
            || typeof pf.destinationAccountId !== "string"
            || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pf.destinationAccountId))) {
            console.error("createPayoutRequest: invalid partnerFee DROPPED, sending without partner_payout_fee (pf 0)",
                String(JSON.stringify(pf)).slice(0, 200));
            pf = null;
        }
        // Ang pattern ng NextPay para sa `description` (spec): ang lampas ay 422 sana, kaya inaalis dito.
        let description = args.description ?? null;
        if (description && (typeof description !== "string" || description.length > 200
            || !/^[a-zA-Z0-9\s\-_.,'!?\/]+$/.test(description))) {
            console.error("createPayoutRequest: invalid description DROPPED, sending without it", String(description).slice(0, 80));
            description = null;
        }
        const data = await this.request("POST", "/v2/payout-requests", {
            body: {
                source_account_id: args.sourceAccountId,
                amount_cents: args.amountCents,
                currency: "PHP",              // ⚠️ "PHP", hindi "PHP/2" — iba sa payment-intents
                settlement_rail: args.rail,
                status: "published",
                external_id: args.externalId,
                ...(args.label ? { label: args.label } : {}),
                ...(args.memo ? { payout_memo: args.memo } : {}),
                // 🔴 0.2% NG AVA: kada BAHAGI kinukuha ng NextPay, sa balanse (hindi sa halaga).
                ...(pf && pf.amountCents > 0 ? {
                    partner_payout_fee: {
                        amount_cents: pf.amountCents,
                        destination_account_id: pf.destinationAccountId,
                    },
                } : {}),
                ...(description ? { description } : {}),
            },
            idempotencyKey: `payout-${args.externalId}`,
        });
        return {
            id: String(data.id ?? ""),
            status: String(data.status ?? ""),
            amountCents: Number(data.amount_cents ?? 0),
        };
    }

    /**
     * MIRAI refunds ONLY: send a refund to the CUSTOMER's GCash/bank.
     * Unlike createPayoutRequest (merchant's own account), this one takes a destination, so it must only
     * ever be called by mirai-license's refundConfirm: fixed amount (order amount minus the fee, never
     * from the request), one per paid order, inside the refund window, after the buyer confirmed from
     * their email. Amount is capped here too.
     */
    async createRefundPayout(args: {
        sourceAccountId: string;
        amountCents: number;
        externalId: string;
        bankCode: string;
        accountName: string;
        accountNumber: string;
        memo?: string;
    }): Promise<{ id: string; status: string; amountCents: number }> {
        if (!args.sourceAccountId) throw new Error("createRefundPayout: missing sourceAccountId");
        if (!Number.isInteger(args.amountCents) || args.amountCents <= 0 || args.amountCents > 100000) {
            throw new Error(`createRefundPayout: amount out of range: ${args.amountCents}`);
        }
        if (!/^mirai-refund-[0-9a-f-]{36}$/.test(args.externalId)) throw new Error("createRefundPayout: bad externalId");
        if (!/^[A-Z0-9]{8,11}$/.test(args.bankCode)) throw new Error("createRefundPayout: bad bank code");
        if (!/^\d{6,20}$/.test(args.accountNumber)) throw new Error("createRefundPayout: bad account number");
        const data = await this.request("POST", "/v2/payout-requests", {
            body: {
                source_account_id: args.sourceAccountId,
                amount_cents: args.amountCents,
                currency: "PHP",
                settlement_rail: "instapay",
                status: "published",
                external_id: args.externalId,
                settlement_account: {
                    bank_account_name: args.accountName.slice(0, 80),
                    bank_account_number: args.accountNumber,
                    bank_code: args.bankCode,
                },
                ...(args.memo ? { payout_memo: args.memo.slice(0, 60) } : {}),
            },
            idempotencyKey: `payout-${args.externalId}`,
        });
        return { id: String(data.id ?? ""), status: String(data.status ?? ""), amountCents: Number(data.amount_cents ?? 0) };
    }

    async cancelPaymentIntent(id: string, reason?: string): Promise<PaymentIntentResult> {
        if (!id) throw new Error("cancelPaymentIntent: kailangan ang id");
        const data = await this.request(
            "PATCH",
            `/v2/payment-intents/${encodeURIComponent(id)}/cancel`,
            { body: { reason: reason ?? null } },
        );
        return normalizeIntent(data);
    }

    /**
     * SANDBOX LANG. Nagpapanggap na nagbayad ang customer, para masubukan ang
     * buong daan nang walang tunay na pera.
     *
     * Tumatanggi siya sa `pk_live_` — hindi dahil bawal siya ng NextPay, kundi
     * dahil ang pagtawag nito sa live ay palatandaan ng maling naka-wire na env,
     * at doon lumilipad ang tunay na pera.
     */
    async simulatePayment(instrumentId: string, simulateFailure = false): Promise<Record<string, unknown>> {
        if (!this.isSandbox) {
            throw new Error("simulatePayment: SANDBOX lang. `pk_live_` ang naka-configure — huminto.");
        }
        if (!instrumentId) throw new Error("simulatePayment: kailangan ang instrumentId");
        return await this.request("POST", "/v2/payment-simulations/payment-instrument", {
            body: { payment_instrument_id: instrumentId, simulate_failure: simulateFailure },
        });
    }

    // =================================================================
    // 🔴 ANG 0.2% NG AVA (`cafe-pay/ava-share.ts`, 2026-12-05). Kapareho ng sa
    // Daet Kitchen (`daet-pay/ava-share.ts`), at kinopya mula sa `_shared/nextpay.ts`
    // ng ava-pay ng restaurant (napatunayan sa sandbox at live, 2026-11-29).
    // BASA LANG lahat ng nasa ibaba. Dagdag lang: walang binagong dating method.
    // ⚠️ `page_size`, hindi `limit` (ang `limit=100` ay 10 lang kada pahina).
    // =================================================================

    /**
     * Ang pagkakakilanlan ng merchant (para sa bantay ng AVA_FEE sa `ava-share.ts`).
     * Basa lang. Kapareho ng sa Daet (doon ay idinadagdag ng `port-daet-pay.py`).
     */
    async getMerchantIdentity(merchantId: string): Promise<{
        id: string; externalId: string | null; displayName: string | null;
    }> {
        if (!merchantId) throw new Error("getMerchantIdentity: kailangan ang merchantId");
        const d = await this.request("GET", `/v2/merchants/${encodeURIComponent(merchantId)}`);
        return {
            id: String(d.id ?? ""),
            externalId: (d.external_id as string) ?? null,
            displayName: (d.display_name as string) ?? null,
        };
    }

    /** Kaninong merchant ang account, at ano ang external_id niya? Basa lang. */
    async getAccountIdentity(accountId: string): Promise<{
        id: string; externalId: string | null; merchantId: string | null;
    }> {
        if (!accountId) throw new Error("getAccountIdentity: kailangan ang accountId");
        const d = await this.request("GET", `/v2/accounts/${encodeURIComponent(accountId)}`);
        return {
            id: String(d.id ?? ""),
            externalId: (d.external_id as string) ?? null,
            merchantId: (d.merchant_id as string) ?? null,
        };
    }

    /**
     * Ang ledger mula NGAYON pabalik hanggang `sinceMs` lang (pinakabago muna). BUO
     * (`complete`) kapag ang isang pahina ay nagtapos sa posting na mas matanda sa
     * `sinceMs`, o umabot sa `total_count` / `total_pages`. HINDI buo: kisame ng pahina,
     * pahinang walang naidagdag (inuulit), hindi listahan, o walang `sinceMs`.
     */
    async listPostingsSince(accountId: string, sinceMs: number, maxPages = 120): Promise<{ rows: Array<Record<string, unknown>>; complete: boolean }> {
        if (!accountId) throw new Error("listPostingsSince: kailangan ang accountId");
        const all: Array<Record<string, unknown>> = [];
        if (!Number.isFinite(sinceMs)) return { rows: all, complete: false };
        const seen = new Set<string>();
        let repeats = 0;
        for (let page = 1; page <= maxPages; page++) {
            const d = await this.request("GET",
                `/v2/accounts/${encodeURIComponent(accountId)}/postings?page=${page}&page_size=100`) as Record<string, unknown>;
            if (!Array.isArray(d.data)) return { rows: all, complete: false };
            const rows = d.data as Array<Record<string, unknown>>;
            let added = 0;
            for (const r of rows) {
                const id = r && r.id != null ? String(r.id) : "";
                const key = id ? "id:" + id : "row:" + JSON.stringify(r);
                if (seen.has(key)) continue;
                seen.add(key);
                all.push(r);
                added++;
            }
            const total = Number(d.total_count), pages = Number(d.total_pages);
            if (d.total_count != null && Number.isFinite(total)) {
                if (all.length >= total) return { rows: all, complete: true };
            } else if (d.total_pages != null && Number.isFinite(pages) && page >= pages && added > 0) {
                return { rows: all, complete: true };
            }
            if (added === 0) { if (++repeats >= 2) return { rows: all, complete: false }; continue; }
            repeats = 0;
            const last = Date.parse(String(rows[rows.length - 1]?.created_at ?? ""));
            if (Number.isFinite(last) && last < sinceMs) return { rows: all, complete: true };
        }
        return { rows: all, complete: false };
    }

    /**
     * Isang PAHINA ng payout requests ng account: pinakabago muna, walang cursor, at
     * KAILANGAN ang `source_account_id`. `isList: false` = hindi listahan ang sagot
     * (HINDI "wala").
     */
    async listPayoutRequestsPage(accountId: string, page: number, pageSize = 100): Promise<{
        rows: Array<{ id: string; external_id: string | null; created_at: string; status: string; amount_cents: number; description: string | null }>;
        totalCount: number | null; totalPages: number | null; isList: boolean;
    }> {
        if (!accountId) throw new Error("listPayoutRequestsPage: kailangan ang accountId");
        const size = Math.min(100, Math.max(1, Math.trunc(pageSize)));
        const d = await this.request("GET",
            `/v2/payout-requests?source_account_id=${encodeURIComponent(accountId)}&page=${page}&page_size=${size}`) as Record<string, unknown>;
        const isList = Array.isArray(d.data);
        const num = (v: unknown) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
        return {
            rows: isList ? (d.data as Array<Record<string, unknown>>).map((r) => ({
                id: String(r.id ?? ""),
                external_id: (r.external_id as string) ?? null,
                created_at: String(r.created_at ?? ""),
                status: String(r.status ?? ""),
                amount_cents: Number(r.amount_cents ?? 0),
                // Ang tatak ng 0.2% (checkpoint) ay dito binabasa.
                description: (r.description as string) ?? null,
            })).filter((r) => r.id) : [],
            totalCount: num(d.total_count), totalPages: num(d.total_pages), isList,
        };
    }

    /**
     * Ang mga BAHAGI (payouts) ng isang payout request: `processing → reconciling →
     * succeeded | failed | processing_failed`. `fee_cents` = ₱10 + partner fee kada bahagi;
     * `null` = walang iniulat (hindi kailanman "0").
     */
    async listPayoutsOfRequest(payoutRequestId: string): Promise<{
        rows: Array<{ id: string; status: string; amount_cents: number; fee_cents: number | null }>; complete: boolean;
    }> {
        if (!payoutRequestId) throw new Error("listPayoutsOfRequest: kailangan ang id");
        return await this.listAllPaged(
            (page) => `/v2/payout-requests/${encodeURIComponent(payoutRequestId)}/payouts?page=${page}&page_size=100`,
            20, 2000,
            (r) => ({
                id: String(r.id ?? ""), status: String(r.status ?? ""), amount_cents: Number(r.amount_cents ?? 0),
                fee_cents: r.fee_cents != null && Number.isSafeInteger(Number(r.fee_cents)) ? Number(r.fee_cents) : null,
            }),
            true,
        );
    }

    /**
     * Ang loop ng listahan (`{ data, total_count, total_pages, page, page_size }`, pinakabago
     * muna). BUO lamang kapag ang nakuha (walang doble) ay umabot sa `total_count`, o ang
     * pahina ay umabot sa `total_pages`. Ang walang-lamang pahina na walang bilang ay HINDI patunay.
     */
    private async listAllPaged<T>(
        pathOf: (page: number) => string, maxPages: number, hardMax: number,
        shape: (r: Record<string, unknown>) => T, keepNoId: boolean,
    ): Promise<{ rows: T[]; complete: boolean }> {
        const seen = new Set<string>();
        const all: T[] = [];
        for (let page = 1; page <= maxPages; page++) {
            const d = await this.request("GET", pathOf(page)) as Record<string, unknown>;
            if (!Array.isArray(d.data)) return { rows: all, complete: false };
            const rows = d.data as Array<Record<string, unknown>>;
            const total = Number(d.total_count), pages = Number(d.total_pages);
            let added = 0;
            for (const r of rows) {
                const id = r && r.id != null ? String(r.id) : "";
                if (id) { if (seen.has(id)) continue; seen.add(id); }
                else if (!keepNoId) continue;
                all.push(shape(r));
                added++;
            }
            if (d.total_count != null && Number.isFinite(total)) {
                if (all.length >= total) return { rows: all, complete: true };
            } else if (d.total_pages != null && Number.isFinite(pages) && page >= pages && added > 0) {
                return { rows: all, complete: true };
            }
            if (added === 0 || all.length >= hardMax) return { rows: all, complete: false };
        }
        return { rows: all, complete: false };
    }

    private async request(
        method: "GET" | "POST" | "PATCH",
        path: string,
        opts: { body?: unknown; idempotencyKey?: string } = {},
    ): Promise<Record<string, unknown>> {
        const headers: Record<string, string> = {
            Authorization: this.authHeader,
            Accept: "application/json",
        };
        if (opts.body !== undefined) headers["Content-Type"] = "application/json";
        if (opts.idempotencyKey) headers["X-Idempotency-Key"] = opts.idempotencyKey;

        let res: Response;
        try {
            res = await fetch(`${this.baseUrl}${path}`, {
                method,
                headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
                signal: AbortSignal.timeout(this.timeoutMs),
            });
        } catch (e) {
            // Timeout o network. Walang naabot na server, kaya statusCode 0 —
            // at `retryable`, dahil walang masabi ang gateway tungkol sa request.
            const why = (e as Error)?.name === "TimeoutError"
                ? `timeout pagkatapos ng ${this.timeoutMs}ms`
                : String((e as Error)?.message || e);
            throw new NextPayError(`Hindi maabot ang NextPay: ${why}`, 0, null);
        }

        const text = await res.text();
        let data: unknown;
        try { data = text ? JSON.parse(text) : {}; } catch { data = text; }
        if (!res.ok) {
            const rec = (data && typeof data === "object") ? (data as Record<string, unknown>) : {};
            const detail = rec.detail ?? rec.code ?? text;
            throw new NextPayError(`NextPay ${res.status}: ${detail}`, res.status, data);
        }
        return (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
    }
}

/**
 * Nakabaon nang malalim ang QR sa sagot:
 *   payment_instrument.actions[] → `action_kind: "qr.present"`
 *     → client_instructions.qrph_string        (EMVCo, tayo ang magre-render)
 *     → client_instructions.qrph_base64_string (handa nang PNG)
 * Kapareho ito ng napatunayang client, hindi binago.
 */
function normalizeIntent(data: Record<string, unknown>): PaymentIntentResult {
    const instrument = (data.payment_instrument as Record<string, unknown> | undefined) ?? null;
    const actions = (instrument?.actions as Array<Record<string, unknown>> | undefined) ?? [];
    const qrAction = actions.find((a) => a.action_kind === "qr.present");
    const ci = (qrAction?.client_instructions as Record<string, unknown> | undefined) ?? {};
    const base64 = ci.qrph_base64_string as string | undefined;
    return {
        id: String(data.id ?? ""),
        status: String(data.status ?? "pending"),
        amountCentavos: Number(data.amount ?? 0),
        expiresAt: (data.expires_at as string | null) ?? null,
        instrumentId: instrument ? String(instrument.id ?? "") : null,
        qrString: (ci.qrph_string as string | undefined) ?? null,
        qrImageDataUrl: base64 ? `data:image/png;base64,${base64}` : null,
    };
}
