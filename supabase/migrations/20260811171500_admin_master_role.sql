-- 1. ADICIONA ROLE admin_master AO ENUM
-- Nota: Enums não podem ser alterados dentro de uma transação com IF NOT EXISTS para valores individuais de forma limpa em todas as versões do PG,
-- mas aqui usaremos a abordagem segura para o ambiente Supabase.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'admin_master';

-- 2. FUNÇÃO DE VERIFICAÇÃO DE ADMIN MASTER
CREATE OR REPLACE FUNCTION public.is_admin_master()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin_master');
$$;
REVOKE ALL ON FUNCTION public.is_admin_master() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin_master() TO authenticated;

-- 3. ATUALIZA is_admin PARA INCLUIR admin_master
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'admin_master');
$$;

-- 4. HARDENING DO set_user_role
-- Impede que admins comuns gerenciem o admin_master ou a si mesmos
CREATE OR REPLACE FUNCTION public.set_user_role(_user_id uuid, _role app_role, _enable boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  -- Apenas admins (admin ou master) podem rodar isso
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Apenas administradores podem alterar papeis'; END IF;
  
  -- Ninguém altera o próprio papel
  IF _user_id = auth.uid() THEN RAISE EXCEPTION 'Nao e permitido alterar o proprio papel'; END IF;

  -- Se o alvo for um admin_master, APENAS outro admin_master pode mexer
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = 'admin_master') THEN
    IF NOT public.is_admin_master() THEN 
      RAISE EXCEPTION 'Apenas o Admin Master pode gerenciar outro Admin Master'; 
    END IF;
  END IF;

  -- Se estiver tentando CONCEDER admin_master, APENAS um master pode fazer isso
  IF _role = 'admin_master' AND NOT public.is_admin_master() THEN
    RAISE EXCEPTION 'Apenas o Admin Master pode conceder privilégios de Master';
  END IF;

  IF _enable THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_user_id, _role) ON CONFLICT DO NOTHING;
  ELSE
    -- Proteção contra deleção do último admin (qualquer tipo)
    IF (_role = 'admin' OR _role = 'admin_master') AND 
       (SELECT count(*) FROM public.user_roles WHERE role IN ('admin', 'admin_master')) <= 1 THEN
      RAISE EXCEPTION 'E necessario manter ao menos um administrador ativo no sistema';
    END IF;
    DELETE FROM public.user_roles WHERE user_id = _user_id AND role = _role;
  END IF;
  RETURN true;
END $$;

-- 5. ATUALIZA admin_list_users PARA MASTER
CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (user_id uuid, full_name text, email text, phone text, roles app_role[], created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.email, p.phone,
         coalesce(array_agg(ur.role ORDER BY ur.role) FILTER (WHERE ur.role IS NOT NULL), '{}'::app_role[]),
         p.created_at
    FROM public.profiles p
    LEFT JOIN public.user_roles ur ON ur.user_id = p.id
   WHERE public.is_admin()
   GROUP BY p.id
   ORDER BY p.created_at DESC;
$$;

-- 6. GRANTs FINAIS
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role, boolean) TO authenticated;

-- 7. PROMOÇÃO DO USUÁRIO luizlincon93@gmail.com
-- Tenta encontrar o usuário e promover para admin_master. Se não existir, o fluxo de auth cuidará do role inicial.
DO $$
DECLARE _target_uid uuid;
BEGIN
  SELECT id INTO _target_uid FROM auth.users WHERE email = 'luizlincon93@gmail.com';
  IF _target_uid IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_target_uid, 'admin_master') ON CONFLICT DO NOTHING;
    -- Remove roles redundantes se houver
    DELETE FROM public.user_roles WHERE user_id = _target_uid AND role IN ('admin', 'student');
  END IF;
END $$;
