-- PEOPLE
DROP POLICY IF EXISTS "Enable insert for anon users" ON public.people;
DROP POLICY IF EXISTS "Enable insert for authenticated users" ON public.people;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.people;
DROP POLICY IF EXISTS "Enable update for users own record" ON public.people;

REVOKE ALL ON public.people FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.people TO authenticated;
GRANT ALL ON public.people TO service_role;

CREATE POLICY "people_select_self_or_family_or_admin" ON public.people
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.family_relationships fr
    JOIN public.people p2 ON p2.id = fr.parent_person_id
    WHERE fr.child_person_id = people.id AND p2.user_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.family_relationships fr
    JOIN public.people p3 ON p3.id = fr.child_person_id
    WHERE fr.parent_person_id = people.id AND p3.user_id = auth.uid()
  )
);

CREATE POLICY "people_insert_self_or_admin" ON public.people
FOR INSERT TO authenticated
WITH CHECK (public.is_admin() OR user_id = auth.uid() OR user_id IS NULL);

CREATE POLICY "people_update_self_or_admin" ON public.people
FOR UPDATE TO authenticated
USING (public.is_admin() OR user_id = auth.uid())
WITH CHECK (public.is_admin() OR user_id = auth.uid());

-- FAMILY RELATIONSHIPS
DROP POLICY IF EXISTS "Enable all for authenticated users" ON public.family_relationships;
DROP POLICY IF EXISTS "Enable insert for anon family" ON public.family_relationships;
DROP POLICY IF EXISTS "Enable read access for family" ON public.family_relationships;

REVOKE ALL ON public.family_relationships FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.family_relationships TO authenticated;
GRANT ALL ON public.family_relationships TO service_role;

CREATE POLICY "family_select_member_or_admin" ON public.family_relationships
FOR SELECT TO authenticated
USING (
  public.is_admin()
  OR EXISTS (SELECT 1 FROM public.people p WHERE p.id = family_relationships.parent_person_id AND p.user_id = auth.uid())
  OR EXISTS (SELECT 1 FROM public.people p WHERE p.id = family_relationships.child_person_id AND p.user_id = auth.uid())
);

CREATE POLICY "family_insert_parent_or_admin" ON public.family_relationships
FOR INSERT TO authenticated
WITH CHECK (
  public.is_admin()
  OR EXISTS (SELECT 1 FROM public.people p WHERE p.id = family_relationships.parent_person_id AND p.user_id = auth.uid())
);

CREATE POLICY "family_update_admin" ON public.family_relationships
FOR UPDATE TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- SECURITY DEFINER FUNCTIONS: no anonymous execution
REVOKE EXECUTE ON FUNCTION public.identify_person(text, text, text, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.admin_exists() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.admin_list_users() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.claim_initial_admin(text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.create_minor_student(text, date, text, text, text, uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role, boolean) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.is_admin_master() FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.can_view_student(uuid) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.current_teacher_id() FROM anon, public;

GRANT EXECUTE ON FUNCTION public.identify_person(text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_exists() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_initial_admin(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_minor_student(text, date, text, text, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, public.app_role, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin_master() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_view_student(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.current_teacher_id() TO authenticated, service_role;