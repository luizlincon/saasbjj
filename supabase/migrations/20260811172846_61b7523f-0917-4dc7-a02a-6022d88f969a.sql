-- Migration: Camada 2C-1 Facial Security and Consent

-- 1. Create biometric consent history table
CREATE TABLE public.facial_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    guardian_id UUID REFERENCES public.guardians(id) ON DELETE SET NULL, -- If minor
    term_version TEXT NOT NULL,
    consent_given BOOLEAN NOT NULL DEFAULT true,
    purpose TEXT DEFAULT 'frequencia_academia',
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.facial_consents TO authenticated;
GRANT ALL ON public.facial_consents TO service_role;
ALTER TABLE public.facial_consents ENABLE ROW LEVEL SECURITY;

-- RLS: Admin can see all, Teachers can see if they can view student, Students/Guardians can see their own
CREATE POLICY "facial_consents_admin" ON public.facial_consents FOR ALL TO authenticated
    USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "facial_consents_view" ON public.facial_consents FOR SELECT TO authenticated
    USING (
        public.can_view_student(student_id) OR 
        (auth.uid() IN (SELECT user_id FROM public.students WHERE id = student_id)) OR
        (auth.uid() IN (SELECT user_id FROM public.guardians WHERE id = guardian_id))
    );

-- 2. Refactor facial_profiles to include version and better status
ALTER TABLE public.facial_profiles 
ADD COLUMN IF NOT EXISTS algorithm_version TEXT DEFAULT 'v1',
ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ativo';

-- 3. Biometric Audit Logs (no templates here!)
CREATE TABLE public.biometric_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    action TEXT NOT NULL, -- 'enroll', 'recapture', 'deactivate', 'delete'
    performed_by UUID NOT NULL REFERENCES auth.users(id),
    details JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.biometric_audit_logs TO authenticated;
GRANT ALL ON public.biometric_audit_logs TO service_role;
ALTER TABLE public.biometric_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "biometric_audit_admin" ON public.biometric_audit_logs FOR ALL TO authenticated
    USING (public.is_admin());

-- 4. Trigger to ensure ONLY ONE active facial profile per student (Recapture rule)
CREATE OR REPLACE FUNCTION public.ensure_single_active_facial_profile()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.active = true THEN
        UPDATE public.facial_profiles
        SET active = false, status = 'inativo'
        WHERE student_id = NEW.student_id AND id <> NEW.id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tr_facial_profile_recapture
    BEFORE INSERT OR UPDATE ON public.facial_profiles
    FOR EACH ROW EXECUTE FUNCTION public.ensure_single_active_facial_profile();

-- 5. View to expose facial status WITHOUT the descriptor (Privacy by design)
CREATE OR REPLACE VIEW public.student_facial_status AS
SELECT 
    id,
    student_id,
    active,
    status,
    consent_given,
    consent_at,
    quality_score,
    algorithm_version,
    photo_url,
    created_at,
    updated_at
FROM public.facial_profiles;

GRANT SELECT ON public.student_facial_status TO authenticated;

-- 6. Hardening RLS on facial_profiles: only admin_master or specialized RPCs should handle descriptors
DROP POLICY IF EXISTS "facial_profiles_view" ON public.facial_profiles;
CREATE POLICY "facial_profiles_view_restricted" ON public.facial_profiles FOR SELECT TO authenticated
    USING (public.is_admin());

-- 7. Grant on functions
GRANT EXECUTE ON FUNCTION public.ensure_single_active_facial_profile TO authenticated;
