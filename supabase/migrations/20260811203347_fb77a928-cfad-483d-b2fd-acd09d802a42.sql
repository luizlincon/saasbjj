
-- ############################################################################
-- CHECKMAT FLOW - CAMADA SMART FAMILY LINKING
-- Foundation: people and family_relationships
-- ############################################################################

-- 1. Tabela Unificada de Pessoas
CREATE TABLE IF NOT EXISTS public.people (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    
    -- Identidade
    full_name TEXT NOT NULL,
    birth_date DATE,
    cpf TEXT UNIQUE,
    email TEXT,
    phone TEXT,
    
    -- Vínculo com Auth (opcional)
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    
    -- Metadata
    metadata JSONB DEFAULT '{}'::jsonb
);

-- Grants
GRANT SELECT, INSERT, UPDATE ON public.people TO authenticated;
GRANT ALL ON public.people TO service_role;
GRANT SELECT ON public.people TO anon; 

-- 2. Tabela de Relacionamentos Familiares
CREATE TABLE IF NOT EXISTS public.family_relationships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    
    parent_person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
    child_person_id UUID NOT NULL REFERENCES public.people(id) ON DELETE CASCADE,
    
    relationship_type TEXT DEFAULT 'parent' NOT NULL,
    
    UNIQUE(parent_person_id, child_person_id)
);

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.family_relationships TO authenticated;
GRANT ALL ON public.family_relationships TO service_role;
GRANT SELECT ON public.family_relationships TO anon;

-- 3. RLS
ALTER TABLE public.family_relationships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.people ENABLE ROW LEVEL SECURITY;

-- Políticas
DROP POLICY IF EXISTS "Enable read access for all users" ON public.people;
CREATE POLICY "Enable read access for all users" ON public.people FOR SELECT USING (true);
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.people;
CREATE POLICY "Enable insert for authenticated users" ON public.people FOR INSERT TO authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "Enable insert for anon users" ON public.people;
CREATE POLICY "Enable insert for anon users" ON public.people FOR INSERT TO anon WITH CHECK (true);
DROP POLICY IF EXISTS "Enable update for users own record" ON public.people;
CREATE POLICY "Enable update for users own record" ON public.people FOR UPDATE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Enable read access for family" ON public.family_relationships;
CREATE POLICY "Enable read access for family" ON public.family_relationships FOR SELECT USING (true);
DROP POLICY IF EXISTS "Enable all for authenticated users" ON public.family_relationships;
CREATE POLICY "Enable all for authenticated users" ON public.family_relationships FOR ALL TO authenticated USING (true);
DROP POLICY IF EXISTS "Enable insert for anon family" ON public.family_relationships;
CREATE POLICY "Enable insert for anon family" ON public.family_relationships FOR INSERT TO anon WITH CHECK (true);

-- 4. RPC Identify Person
CREATE OR REPLACE FUNCTION public.identify_person(
    _cpf TEXT DEFAULT NULL,
    _email TEXT DEFAULT NULL,
    _full_name TEXT DEFAULT NULL,
    _phone TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    found_id UUID;
BEGIN
    IF _cpf IS NOT NULL THEN
        SELECT id INTO found_id FROM public.people WHERE cpf = _cpf LIMIT 1;
        IF found_id IS NOT NULL THEN RETURN found_id; END IF;
    END IF;

    IF _email IS NOT NULL AND _full_name IS NOT NULL THEN
        SELECT id INTO found_id FROM public.people 
        WHERE email = _email AND lower(full_name) = lower(_full_name) 
        LIMIT 1;
        IF found_id IS NOT NULL THEN RETURN found_id; END IF;
    END IF;

    IF _phone IS NOT NULL AND _full_name IS NOT NULL THEN
        SELECT id INTO found_id FROM public.people 
        WHERE phone = _phone AND lower(full_name) = lower(_full_name) 
        LIMIT 1;
        IF found_id IS NOT NULL THEN RETURN found_id; END IF;
    END IF;

    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.identify_person(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.identify_person(TEXT, TEXT, TEXT, TEXT) TO authenticated, anon;
