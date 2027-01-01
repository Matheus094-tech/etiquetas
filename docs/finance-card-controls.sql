-- Apply as one migration after existing finance migrations. No existing data overwritten.
begin;
alter table public.finance_accounts add column if not exists credit_limit_cents bigint
  check (credit_limit_cents is null or (kind = 'credit_card' and credit_limit_cents >= 0 and credit_limit_cents <= 99999999999));

-- Payment/credit and invoice reduction are one transaction. Invoker uses existing RLS.
create or replace function public.finance_card_adjust(
  p_house uuid, p_ledger uuid, p_card text, p_due date, p_amount bigint,
  p_expected bigint, p_account uuid, p_date date, p_operation uuid,
  p_mode text, p_reason text
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  r record;
  v_total bigint;
  v_remaining bigint := p_amount;
  v_prefix text := 'Fatura · ' || p_card;
  v_description text;
  v_existing record;
begin
  if auth.uid() is null or not private.can_access_finance_ledger(p_house,p_ledger)
    or p_card is null or length(trim(p_card)) not between 1 and 100
    or strpos(p_card,' · ') > 0 or p_due is null
    or p_amount is null or p_amount <= 0 or p_expected is null or p_amount > p_expected
    or p_date is null or p_date > (now() at time zone 'America/Sao_Paulo')::date
    or p_operation is null or p_mode is null or p_mode not in ('payment','refund') then
    raise exception 'Dados inválidos ou acesso negado';
  end if;
  if p_mode = 'payment' then
    if not exists (select 1 from public.finance_accounts a where a.id=p_account
      and a.house_id=p_house and a.ledger_id=p_ledger and not a.archived
      and a.kind in ('bank','cash','investment')) then
      raise exception 'Conta de pagamento inválida';
    end if;
    v_description := v_prefix || ' · Pagamento registrado';
  else
    if p_account is not null or p_reason is null or length(trim(p_reason)) not between 1 and 70 then
      raise exception 'Informe o motivo do estorno';
    end if;
    v_description := v_prefix || ' · Estorno · ' || trim(p_reason);
  end if;
  -- Serialize adjustments of a single invoice, including retry of the same operation.
  perform pg_advisory_xact_lock(hashtextextended(p_house::text || p_ledger::text || v_prefix || p_due::text,0));
  select * into v_existing from public.finance_transactions where id=p_operation and house_id=p_house and ledger_id=p_ledger;
  if found then
    if v_existing.description=v_description and v_existing.amount_cents=p_amount
      and v_existing.due_on=p_due and v_existing.paid_on=p_date and v_existing.account_id is not distinct from p_account
      and v_existing.status='posted'
      and v_existing.notes=(case when p_mode='payment' then 'nexo.cash.v1' else 'nexo.card.adjustment.v1' end)
      then return p_expected-p_amount; end if;
    raise exception 'Operação já utilizada';
  end if;
  select coalesce(sum(amount_cents),0) into v_total from (
    select t.amount_cents from public.finance_transactions t
    where t.house_id=p_house and t.ledger_id=p_ledger and t.due_on=p_due
      and t.status='planned' and t.kind='expense' and t.notes='nexo.cash.v1'
      and (t.description=v_prefix or left(t.description,length(v_prefix)+3)=v_prefix || ' · ')
    order by t.id for update
  ) locked_rows;
  if v_total <> p_expected then raise exception 'A fatura mudou; atualize antes de repetir'; end if;
  -- Reduce original pending rows, leaving zeroed rows cancelled for audit.
  for r in select t.id,t.amount_cents from public.finance_transactions t
    where t.house_id=p_house and t.ledger_id=p_ledger and t.due_on=p_due
      and t.status='planned' and t.kind='expense' and t.notes='nexo.cash.v1'
      and (t.description=v_prefix or left(t.description,length(v_prefix)+3)=v_prefix || ' · ')
    order by t.id for update
  loop
    exit when v_remaining=0;
    if r.amount_cents <= v_remaining then
      update public.finance_transactions set status='cancelled' where id=r.id;
      v_remaining := v_remaining-r.amount_cents;
    else
      update public.finance_transactions set amount_cents=amount_cents-v_remaining where id=r.id;
      v_remaining := 0;
    end if;
  end loop;
  if v_remaining <> 0 then raise exception 'Saldo da fatura insuficiente'; end if;
  insert into public.finance_transactions(id,house_id,ledger_id,account_id,kind,status,description,
    amount_cents,occurred_on,due_on,paid_on,notes)
  values(p_operation,p_house,p_ledger,p_account,case when p_mode='payment' then 'expense' else 'income' end,
    'posted',v_description,p_amount,p_date,p_due,p_date,
    case when p_mode='payment' then 'nexo.cash.v1' else 'nexo.card.adjustment.v1' end);
  return v_total-p_amount;
end;
$$;
revoke all on function public.finance_card_adjust(uuid,uuid,text,date,bigint,bigint,uuid,date,uuid,text,text) from public;
grant execute on function public.finance_card_adjust(uuid,uuid,text,date,bigint,bigint,uuid,date,uuid,text,text) to authenticated;
-- Reconcile confirmed outstanding invoice and explicitly covered estimates atomically.
create or replace function public.finance_card_reconcile(
  p_house uuid, p_ledger uuid, p_card text, p_due date, p_target bigint,
  p_expected bigint, p_forecasts jsonb, p_operation uuid
) returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  v_prefix text := 'Fatura · ' || p_card;
  v_total bigint;
  v_ids uuid[];
  v_delta bigint;
  v_reduce bigint;
  v_removed bigint := 0;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_label text;
  r record;
  f record;
begin
  if auth.uid() is null or not private.can_access_finance_ledger(p_house,p_ledger)
    or p_card is null or p_card <> trim(p_card) or length(p_card) not between 1 and 100
    or strpos(p_card,' · ')>0 or p_due is null or p_operation is null
    or p_target is null or p_target not between 0 and 99999999999
    or p_expected is null or p_expected < 0 or p_forecasts is null
    or jsonb_typeof(p_forecasts)<>'array' or jsonb_array_length(p_forecasts)>300 then
    raise exception 'Dados inválidos ou acesso negado';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_house::text || p_ledger::text || v_prefix || p_due::text,0));
  if exists(select 1 from public.finance_transactions where id=p_operation) then
    raise exception 'Operação já registrada; atualize a fatura';
  end if;
  select coalesce(sum(amount_cents),0),array_agg(id) into v_total,v_ids from (
    select t.id,t.amount_cents from public.finance_transactions t
    where t.house_id=p_house and t.ledger_id=p_ledger and t.due_on=p_due
      and t.status='planned' and t.kind='expense' and t.notes='nexo.cash.v1'
      and (t.description=v_prefix or left(t.description,length(v_prefix)+3)=v_prefix || ' · ')
    order by t.id for update
  ) locked;
  if v_total<>p_expected then raise exception 'A fatura mudou; atualize antes de repetir'; end if;
  v_delta:=p_target-v_total;
  -- Match each chosen forecast by ID, amount, ledger and reference month.
  for f in select * from jsonb_to_recordset(p_forecasts) as x(id uuid,amount bigint) order by id loop
    update public.finance_transactions set status='cancelled'
      where id=f.id and house_id=p_house and ledger_id=p_ledger
        and status='planned' and kind='expense' and notes='nexo.cash.v1'
        and description like 'Previsão cartão · %'
        and date_trunc('month',due_on)=date_trunc('month',p_due)
        and amount_cents=f.amount;
    if not found then raise exception 'A previsão mudou; atualize antes de repetir'; end if;
    v_removed:=v_removed+f.amount;
  end loop;
  if v_delta>0 then
    insert into public.finance_transactions(id,house_id,ledger_id,kind,status,description,amount_cents,occurred_on,due_on,notes)
    values(gen_random_uuid(),p_house,p_ledger,'expense','planned',v_prefix||' · Complemento da fatura',v_delta,v_today,p_due,'nexo.cash.v1');
  elsif v_delta<0 then
    v_reduce:=-v_delta;
    for r in select id,amount_cents from public.finance_transactions where id=any(v_ids)
      -- Preserve itemized purchases: reconcile only the aggregate and explicit complements.
      and (description=v_prefix or description=v_prefix||' · Complemento da fatura')
      order by id
    loop
      exit when v_reduce=0;
      if r.amount_cents<=v_reduce then
        update public.finance_transactions set status='cancelled' where id=r.id;
        v_reduce:=v_reduce-r.amount_cents;
      else
        update public.finance_transactions set amount_cents=amount_cents-v_reduce where id=r.id;
        v_reduce:=0;
      end if;
    end loop;
    if v_reduce<>0 then raise exception 'A redução atingiria compras detalhadas; revise os lançamentos primeiro'; end if;
  end if;
  if v_delta=0 and v_removed=0 then raise exception 'Nenhum ajuste necessário'; end if;
  v_label:=case when v_delta>0 then 'Acréscimo' when v_delta<0 then 'Redução' else 'Previsões retiradas' end;
  insert into public.finance_transactions(id,house_id,ledger_id,kind,status,description,amount_cents,occurred_on,due_on,paid_on,notes)
  values(p_operation,p_house,p_ledger,case when v_delta>0 then 'expense' else 'income' end,'posted',
    v_prefix||' · Conciliação · '||v_label,case when v_delta=0 then v_removed else abs(v_delta) end,v_today,p_due,v_today,'nexo.card.reconcile.v1');
  return p_target;
end;
$$;
revoke all on function public.finance_card_reconcile(uuid,uuid,text,date,bigint,bigint,jsonb,uuid) from public;
grant execute on function public.finance_card_reconcile(uuid,uuid,text,date,bigint,bigint,jsonb,uuid) to authenticated;
commit;
