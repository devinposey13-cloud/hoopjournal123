DROP POLICY IF EXISTS "Authenticated users can view broadcasts" ON public.broadcast_messages;
CREATE POLICY "Users can view their broadcasts" ON public.broadcast_messages
FOR SELECT TO authenticated
USING (target_audience <> 'specific_user' OR target_user_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can view feature flags" ON public.feature_flags;
CREATE POLICY "Signed-in users can view feature flags" ON public.feature_flags
FOR SELECT TO authenticated
USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Anyone can read alert preferences" ON public.slack_alert_preferences;