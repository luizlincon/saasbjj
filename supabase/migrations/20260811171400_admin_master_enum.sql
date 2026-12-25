-- Valor de enum em migration separada: ADD VALUE nao pode ser usado na mesma transacao que o cria (55P04).
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'admin_master';
