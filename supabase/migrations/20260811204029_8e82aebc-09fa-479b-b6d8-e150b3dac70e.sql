GRANT SELECT ON public.plans TO anon;
GRANT SELECT ON public.plan_prices TO anon;
GRANT SELECT ON public.classes TO anon;
GRANT SELECT ON public.contracts TO anon;
GRANT ALL ON public.plans TO service_role;
GRANT ALL ON public.plan_prices TO service_role;
GRANT ALL ON public.classes TO service_role;
GRANT ALL ON public.contracts TO service_role;