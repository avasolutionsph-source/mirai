-- MIRAI license store. Run once in the Supabase SQL editor of the project that hosts `mirai-license`.
-- Only the edge function (service role) reads or writes these: RLS on, NO policies = closed to anon/auth.
create table if not exists public.mirai_orders (
    id uuid primary key,
    email text not null,
    name text not null default '',
    amount_centavos integer not null,
    status text not null default 'pending' check (status in ('pending','paid','expired','canceled','failed','refunded')),
    intent_id text,
    expires_at timestamptz,
    paid_at timestamptz,
    license_id uuid,
    emailed_at timestamptz,
    email_error text,
    note text,
    created_at timestamptz not null default now()
);
create index if not exists mirai_orders_email_idx on public.mirai_orders (email, created_at desc);

create table if not exists public.mirai_licenses (
    id uuid primary key,
    key text not null unique,
    email text not null,
    name text not null default '',
    order_id uuid unique references public.mirai_orders(id),   -- one license per paid order
    max_devices integer not null default 1,
    transfers_used integer not null default 0,
    revoked boolean not null default false,
    resent_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists mirai_licenses_email_idx on public.mirai_licenses (email);

create table if not exists public.mirai_activations (
    id uuid primary key,
    license_id uuid not null references public.mirai_licenses(id),
    device_id text not null,
    label text not null default '',
    active boolean not null default true,
    activated_at timestamptz not null default now(),
    deactivated_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists mirai_activations_lic_idx on public.mirai_activations (license_id, active);

create table if not exists public.mirai_refunds (
    id uuid primary key,
    order_id uuid not null references public.mirai_orders(id),
    license_id uuid not null references public.mirai_licenses(id),
    email text not null,
    amount_centavos integer not null,          -- what the customer gets back (price minus the fee)
    fee_centavos integer not null,
    bank_code text not null,
    bank_name text not null default '',
    account_name text not null,
    account_number text not null,
    status text not null default 'awaiting' check (status in ('awaiting','sending','sent','failed')),
    token_hash text not null unique,            -- sha256 of the emailed confirm link; the link itself is never stored
    expires_at timestamptz not null,
    confirmed_at timestamptz,
    payout_id text,
    payout_status text,
    sent_at timestamptz,
    error text,
    created_at timestamptz not null default now()
);
create index if not exists mirai_refunds_order_idx on public.mirai_refunds (order_id);
-- at most one refund in flight or done per order
create unique index if not exists mirai_refunds_one_per_order on public.mirai_refunds (order_id) where status in ('sending','sent','failed');

-- Per-caller request limits (bucket = action + hash of the caller IP; raw IPs are never stored).
create table if not exists public.mirai_rate (
    bucket text primary key,
    hits integer not null default 0,
    window_start timestamptz not null default now()
);
create or replace function public.mirai_rate_hit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer;
begin
    insert into mirai_rate as r (bucket, hits, window_start) values (p_bucket, 1, now())
    on conflict (bucket) do update set
        hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
    returning hits into n;
    if random() < 0.01 then delete from mirai_rate where window_start < now() - interval '2 days'; end if;
    return n <= p_max;
end $$;
revoke all on function public.mirai_rate_hit(text, integer, integer) from public, anon, authenticated;

alter table public.mirai_orders enable row level security;
alter table public.mirai_licenses enable row level security;
alter table public.mirai_activations enable row level security;
alter table public.mirai_refunds enable row level security;
alter table public.mirai_rate enable row level security;
revoke all on public.mirai_orders, public.mirai_licenses, public.mirai_activations, public.mirai_refunds, public.mirai_rate from anon, authenticated;

-- Handy views for the owner (SQL editor only):
--   select o.created_at, o.email, o.status, l.key from mirai_orders o left join mirai_licenses l on l.order_id = o.id order by o.created_at desc;
--   update mirai_licenses set revoked = true where key = 'MIRAI-....';          -- refund given
--   update mirai_licenses set transfers_used = 0 where key = 'MIRAI-....';      -- allow more moves (only if MIRAI_SELF_MOVES > 0)
--   Customer changed computers (default policy: support moves it). Frees the key; the new computer can then activate,
--   and the old one locks itself at its next online start:
--   update mirai_activations set active = false, deactivated_at = now() where active and license_id = (select id from mirai_licenses where key = 'MIRAI-....');
