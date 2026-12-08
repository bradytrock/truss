-- Named invoice contracts at the company (IAF, Final Invoice, and so on),
-- plus which contract an invoice uses. The default body stays in default_invoice_terms.

alter table public.companies
  add column if not exists invoice_contract_types jsonb not null default '[]'::jsonb;

alter table public.invoices
  add column if not exists contract_type_id text;

update public.companies
set invoice_contract_types = jsonb_build_array(
  jsonb_build_object(
    'id', gen_random_uuid()::text,
    'name', 'Standard',
    'body', coalesce(nullif(trim(default_invoice_terms), ''), ''),
    'isDefault', true
  )
)
where coalesce(invoice_contract_types, '[]'::jsonb) = '[]'::jsonb
  and coalesce(trim(default_invoice_terms), '') <> '';
