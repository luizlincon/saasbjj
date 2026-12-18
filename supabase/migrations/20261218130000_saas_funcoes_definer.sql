-- SaaS multi-academia, FASE 3 (banco): funções SECURITY DEFINER que ignoram a RLS agora respeitam a academia.
-- Depende de 20261218110000_saas_isolamento.sql. Idempotente (CREATE OR REPLACE).

-- Administração só lista os usuários da PRÓPRIA academia (o dono do SaaS lista todos).
CREATE OR REPLACE FUNCTION public.admin_list_users()
 RETURNS TABLE(user_id uuid, email text, full_name text, roles app_role[], created_at timestamp with time zone)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT
    au.id as user_id,
    au.email::text,
    p.full_name,
    COALESCE(array_agg(ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}') as roles,
    au.created_at
  FROM auth.users au
  LEFT JOIN public.profiles p ON p.id = au.id
  LEFT JOIN public.user_roles ur ON ur.user_id = au.id
  WHERE (public.is_admin() OR public.is_admin_master())
    AND (public.eh_dono_saas()
         OR EXISTS (SELECT 1 FROM public.academia_membros m
                    WHERE m.user_id = au.id AND m.academia_id = public.academia_atual()))
  GROUP BY au.id, p.full_name, au.created_at;
$$;

-- Cliques de afiliados: a academia vem do chamador (o servidor passa a do contexto); sem ela, a do usuário logado.
DROP FUNCTION IF EXISTS public.afiliado_cliques_resumo(uuid);
CREATE OR REPLACE FUNCTION public.afiliado_cliques_resumo(_afiliado uuid DEFAULT NULL::uuid, _academia uuid DEFAULT NULL::uuid)
 RETURNS TABLE(out_afiliado_id uuid, out_pessoas bigint, out_visitas bigint)
 LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $$
  select c.afiliado_id, count(distinct c.visitante), count(*)
    from public.afiliado_cliques c
   where c.academia_id = coalesce(_academia, public.academia_atual())
     and (_afiliado is null or c.afiliado_id = _afiliado)
   group by c.afiliado_id;
$$;
REVOKE ALL ON FUNCTION public.afiliado_cliques_resumo(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.afiliado_cliques_resumo(uuid, uuid) TO authenticated, service_role;

-- Auditoria do Quest: cada consulta filtra pela academia de quem consulta (12 consultas).
CREATE OR REPLACE FUNCTION public.quest_auditoria_geral(_limite integer DEFAULT 50, _antes timestamp with time zone DEFAULT NULL::timestamp with time zone, _categoria text DEFAULT NULL::text)
 RETURNS TABLE(ocorreu_em timestamp with time zone, categoria text, ator uuid, ator_nome text, aluno_nome text, resumo text, detalhe jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$

DECLARE

  _n integer := LEAST(GREATEST(COALESCE(_limite, 50), 1), 200);

  _ate timestamptz := COALESCE(_antes, 'infinity'::timestamptz);
  _ac uuid := public.academia_atual(); -- SaaS: só a academia de quem consulta

BEGIN

  IF NOT COALESCE(public.is_admin(), false) THEN

    RAISE EXCEPTION 'Só a administração consulta a auditoria.' USING ERRCODE = '42501';

  END IF;



  IF _categoria IS NULL OR _categoria IN ('configuracao', 'ajuste_gas') THEN

    RETURN QUERY

    SELECT a.ocorreu_em, CASE WHEN a.acao = 'ajuste_gas' THEN 'ajuste_gas' ELSE 'configuracao' END, a.ator,

           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.academia_id = _ac AND p.id = a.ator),

           (SELECT s.full_name FROM public.students s WHERE a.academia_id = _ac AND a.acao = 'ajuste_gas' AND s.id::text = a.entidade_id),

           a.resumo,

           jsonb_build_object('entidade', a.entidade, 'entidade_id', a.entidade_id, 'antes', a.antes, 'depois', a.depois)

    FROM public.quest_auditoria a

    WHERE a.academia_id = _ac AND a.ocorreu_em < _ate AND (_categoria IS NULL OR _categoria = CASE WHEN a.acao = 'ajuste_gas' THEN 'ajuste_gas' ELSE 'configuracao' END)

    ORDER BY a.ocorreu_em DESC LIMIT _n;

  END IF;



  IF (_categoria IS NULL OR _categoria = 'gas') AND to_regclass('public.gas_extrato') IS NOT NULL THEN

    RETURN QUERY

    SELECT g.created_at, 'gas', NULL::uuid, NULL::text, s.full_name,

           format('%s: %s (%s%s GÁS, saldo %s)', g.origem, g.descricao, CASE WHEN g.quantidade > 0 THEN '+' ELSE '' END, g.quantidade, g.saldo_apos),

           jsonb_build_object('origem', g.origem, 'quantidade', g.quantidade, 'saldo_apos', g.saldo_apos)

    FROM public.gas_extrato g JOIN public.students s ON s.id = g.student_id

    WHERE g.academia_id = _ac AND g.created_at < _ate AND g.origem <> 'ajuste'

    ORDER BY g.created_at DESC LIMIT _n;

  END IF;



  IF (_categoria IS NULL OR _categoria = 'desafio') AND to_regclass('public.quest_aprovacoes') IS NOT NULL THEN

    RETURN QUERY

    SELECT q.created_at, 'desafio', NULL::uuid, NULL::text, s.full_name, format('Desafio: %s', q.resultado), jsonb_build_object('resultado', q.resultado)

    FROM public.quest_aprovacoes q JOIN public.students s ON s.id = q.student_id

    WHERE q.academia_id = _ac AND q.created_at < _ate

    ORDER BY q.created_at DESC LIMIT _n;

  END IF;



  IF (_categoria IS NULL OR _categoria = 'bau') AND to_regclass('public.quest_baus') IS NOT NULL THEN

    RETURN QUERY

    SELECT b.aberto_em, 'bau', NULL::uuid, NULL::text, s.full_name,

           format('Baú aberto: %s → %s', c.nome, COALESCE(i.nome, format('bônus de %s GÁS', b.gas_consolo))),

           jsonb_build_object('categoria', c.nome, 'item', i.nome, 'gas_consolo', b.gas_consolo, 'origem', b.origem)

    FROM public.quest_baus b

    JOIN public.students s ON s.id = b.student_id

    JOIN public.quest_bau_categorias c ON c.id = b.categoria_id

    LEFT JOIN public.quest_itens i ON i.id = b.item_id

    WHERE b.academia_id = _ac AND b.aberto_em IS NOT NULL AND b.aberto_em < _ate

    ORDER BY b.aberto_em DESC LIMIT _n;

    RETURN QUERY

    SELECT b.liberado_em, 'bau', b.concedido_por,

           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.academia_id = _ac AND p.id = b.concedido_por),

           s.full_name, format('Baú concedido pela equipe: %s', c.nome), jsonb_build_object('categoria', c.nome)

    FROM public.quest_baus b

    JOIN public.students s ON s.id = b.student_id

    JOIN public.quest_bau_categorias c ON c.id = b.categoria_id

    WHERE b.academia_id = _ac AND b.origem = 'manual' AND b.liberado_em < _ate

    ORDER BY b.liberado_em DESC LIMIT _n;

  END IF;



  IF (_categoria IS NULL OR _categoria = 'medalha') AND to_regclass('public.quest_conquistas') IS NOT NULL THEN

    RETURN QUERY

    SELECT q.conquistada_em, 'medalha', q.concedida_por,

           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.academia_id = _ac AND p.id = q.concedida_por),

           s.full_name, format('Medalha %s: %s', CASE WHEN q.origem = 'manual' THEN 'concedida pela equipe' ELSE 'conquistada' END, m.nome),

           jsonb_build_object('medalha', m.nome, 'origem', q.origem)

    FROM public.quest_conquistas q

    JOIN public.students s ON s.id = q.student_id

    JOIN public.quest_medalhas m ON m.id = q.medalha_id

    WHERE q.academia_id = _ac AND q.conquistada_em < _ate

    ORDER BY q.conquistada_em DESC LIMIT _n;

  END IF;



  IF (_categoria IS NULL OR _categoria = 'graduacao') AND to_regclass('public.graduations') IS NOT NULL THEN

    RETURN QUERY

    SELECT g.created_at, 'graduacao', g.awarded_by,

           (SELECT COALESCE(NULLIF(p.full_name, ''), p.email) FROM public.profiles p WHERE p.academia_id = _ac AND p.id = g.awarded_by),

           s.full_name, format('Graduação: %s, %sº grau (em %s)', g.belt, g.degree, g.graduated_on),

           jsonb_build_object('faixa', g.belt, 'grau', g.degree, 'data', g.graduated_on)

    FROM public.graduations g JOIN public.students s ON s.id = g.student_id

    WHERE g.academia_id = _ac AND g.created_at < _ate

    ORDER BY g.created_at DESC LIMIT _n;

  END IF;

END $function$;
