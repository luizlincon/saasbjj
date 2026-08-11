CREATE OR REPLACE FUNCTION public.enforce_enrollment_pricing()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE _monthly numeric; _fee numeric; _grace int; _first date; _base date; _day int;
BEGIN
  IF public.is_admin() THEN RETURN NEW; END IF;

  SELECT monthly_amount INTO _monthly FROM public.plan_prices
   WHERE plan_id = NEW.plan_id AND cycle = NEW.cycle AND active LIMIT 1;
  IF _monthly IS NULL THEN RAISE EXCEPTION 'Plano ou ciclo indisponivel'; END IF;

  SELECT signup_fee, signup_fee_grace_days INTO _fee, _grace FROM public.payment_settings LIMIT 1;

  -- Primeira mensalidade sempre derivada do dia de vencimento escolhido.
  _base := greatest(coalesce(NEW.start_date, current_date), current_date);
  _day  := least(greatest(coalesce(NEW.due_day, 10), 1), 28);
  _first := make_date(extract(year from _base)::int, extract(month from _base)::int, _day);
  IF _first < _base THEN
    _first := (_first + interval '1 month')::date;
  END IF;

  NEW.first_due_date := _first;
  NEW.start_date := coalesce(NEW.start_date, current_date);
  NEW.due_day := _day;
  NEW.monthly_amount := _monthly;
  NEW.signup_fee := CASE
    WHEN (_first - current_date) > coalesce(_grace, 10) THEN coalesce(_fee, 0)
    ELSE 0 END;
  NEW.status := 'pendente';
  RETURN NEW;
END $$;