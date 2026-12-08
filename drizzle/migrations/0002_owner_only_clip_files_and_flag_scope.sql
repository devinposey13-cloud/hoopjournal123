DROP POLICY IF EXISTS "Signed-in users can view public clip files" ON storage.objects;

DROP POLICY IF EXISTS "Signed-in users can view feature flags" ON public.feature_flags;
CREATE POLICY "Signed-in users can view approval mode flag" ON public.feature_flags
FOR SELECT TO authenticated
USING (flag_key = 'user_approval_mode');