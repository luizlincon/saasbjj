-- 1. Garante que o usuário luizlincon93@gmail.com seja admin_master se existir no auth.users
DO $$
DECLARE
    target_user_id uuid;
BEGIN
    SELECT id INTO target_user_id FROM auth.users WHERE email = 'luizlincon93@gmail.com';
    
    IF target_user_id IS NOT NULL THEN
        -- Remove roles administrativas legadas para evitar duplicidade
        DELETE FROM public.user_roles WHERE user_id = target_user_id AND role IN ('admin', 'admin_master');
        
        -- Insere como admin_master
        INSERT INTO public.user_roles (user_id, role)
        VALUES (target_user_id, 'admin_master')
        ON CONFLICT (user_id, role) DO NOTHING;
        
        -- Garante que exista um profile
        INSERT INTO public.profiles (id, full_name, email)
        VALUES (target_user_id, 'Luiz Lincon', 'luizlincon93@gmail.com')
        ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
    END IF;
END $$;

-- 2. Atualiza a função de existência de admin para considerar admin_master também
CREATE OR REPLACE FUNCTION public.admin_exists()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles 
    WHERE role IN ('admin', 'admin_master')
  );
$$;
