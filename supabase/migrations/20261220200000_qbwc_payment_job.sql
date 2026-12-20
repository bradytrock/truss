-- Receive a job payment on the same Customer:Job as the invoice.
-- Prefer the invoice job when the payment is applied to an invoice, and send
-- the job address so a missing Customer:Job can be created the same way.

create or replace function public.qbwc_payment_payload(p_payment uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  pay public.payments%rowtype;
  inv public.invoices%rowtype;
  job public.jobs%rowtype;
  company public.companies%rowtype;
  conn public.qbwc_connectors%rowtype;
  v_customer text;
  v_job uuid;
  v_phone text;
begin
  select * into pay from public.payments where id = p_payment;
  if not found then
    return null;
  end if;
  if pay.invoice_id is not null then
    select * into inv from public.invoices where id = pay.invoice_id;
  end if;
  -- An applied payment has to use the invoice customer. When that invoice is
  -- on a job, that job wins even if the payment row points somewhere else.
  v_job := case
    when inv.id is not null and inv.job_id is not null then inv.job_id
    else pay.job_id
  end;
  select * into job from public.jobs where id = v_job;
  select * into company from public.companies where id = pay.company_id;
  select * into conn from public.qbwc_connectors where company_id = pay.company_id;

  v_customer := coalesce(
    (select name from public.clients where id = inv.client_id),
    (select name from public.contacts where id = job.primary_contact_id),
    (select c.name
       from public.opportunities o
       join public.contacts c on c.id = o.primary_contact_id
      where o.id = job.opportunity_id),
    'Homeowner'
  );
  v_phone := coalesce(
    (select phone from public.contacts where id = job.primary_contact_id),
    company.phone,
    ''
  );

  return jsonb_build_object(
    'kind', 'payment',
    'paymentId', pay.id,
    'amount', pay.amount,
    'txnDate', pay.paid_at,
    'reference', coalesce(pay.reference, ''),
    'memo', coalesce(inv.number, pay.reference, ''),
    'customerName', v_customer,
    'jobId', job.id,
    'jobCode', coalesce(job.code, ''),
    'jobName', coalesce(job.name, ''),
    'street', coalesce(job.street, ''),
    'city', coalesce(job.city, ''),
    'state', coalesce(job.state, ''),
    'postalCode', coalesce(job.postal_code, ''),
    'phone', coalesce(v_phone, ''),
    'invoiceNumber', coalesce(inv.number, ''),
    'invoiceTxnId', coalesce(inv.qb_txn_id, ''),
    'depositAccount', coalesce(nullif(trim(conn.bank_account_name), ''), 'Checking'),
    'hasJob', job.id is not null
  );
end;
$$;

notify pgrst, 'reload schema';
