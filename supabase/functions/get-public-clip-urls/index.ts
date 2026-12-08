import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getCorsHeaders } from '../_shared/cors.ts';

// Returns short-lived signed URLs only for clips that are marked public
// AND belong to a public profile. Clip files are otherwise owner-only.
Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const { clipIds } = await req.json().catch(() => ({}));
    if (!Array.isArray(clipIds) || clipIds.length === 0 || clipIds.length > 100 ||
        !clipIds.every((id) => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id))) {
      return json({ error: "Invalid request" }, 400);
    }

    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: clips, error } = await admin
      .from("video_clips")
      .select("id, file_path, user_id")
      .in("id", clipIds)
      .eq("is_public", true);
    if (error) return json({ error: "Could not load clips" }, 500);

    const ownerIds = [...new Set((clips || []).map((c) => c.user_id))];
    const { data: owners } = ownerIds.length
      ? await admin.from("player_settings").select("user_id").in("user_id", ownerIds).eq("is_profile_public", true)
      : { data: [] };
    const publicOwners = new Set((owners || []).map((o) => o.user_id));

    const urls: Record<string, string> = {};
    for (const c of clips || []) {
      if (!c.file_path || !publicOwners.has(c.user_id)) continue;
      const { data } = await admin.storage.from("video-clips").createSignedUrl(c.file_path, 3600);
      if (data?.signedUrl) urls[c.id] = data.signedUrl;
    }
    return json({ urls });
  } catch {
    return json({ error: "Unexpected error" }, 500);
  }
});
