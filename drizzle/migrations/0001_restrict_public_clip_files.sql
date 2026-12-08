DROP POLICY IF EXISTS "Anyone can view public clip files" ON storage.objects;
CREATE POLICY "Signed-in users can view public clip files" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'video-clips'
  AND auth.uid() IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.video_clips vc
    JOIN public.player_settings ps ON ps.user_id = vc.user_id AND ps.is_profile_public = true
    WHERE vc.file_path = storage.objects.name AND vc.is_public = true
  )
);