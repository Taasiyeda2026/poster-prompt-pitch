import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

const programs = new Set([
  "spacetech",
  "premium",
  "portzot-derech",
  "rokhim-olam",
  "biomimicry-elementary",
  "biomimicry-middle",
  "artificial-intelligence",
  "applied-ai",
]);
const allowedTypes = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function hasImageSignature(file: Blob, contentType: string) {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = String.fromCharCode(...bytes);
  switch (contentType) {
    case "image/png":
      return bytes.length >= 8 &&
        bytes[0] === 0x89 && ascii.slice(1, 4) === "PNG" &&
        bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    case "image/jpeg":
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/webp":
      return bytes.length >= 12 && ascii.slice(0, 4) === "RIFF" && ascii.slice(8, 12) === "WEBP";
    case "image/gif":
      return bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii.slice(0, 6));
    case "image/avif":
      return bytes.length >= 12 && ascii.slice(4, 8) === "ftyp" && ascii.slice(8, 12) === "avif";
    default:
      return false;
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (request.method !== "GET") return json(405, { error: "method_not_allowed" });

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const publicKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!projectUrl || !publicKey || !serviceRoleKey) return json(503, { error: "unavailable" });
  if (!token) return json(401, { error: "unauthorized" });

  const url = new URL(request.url);
  const activityId = url.searchParams.get("activityId") ?? "";
  const sourceSystem = url.searchParams.get("sourceSystem") ?? "";
  const posterId = url.searchParams.get("posterId") ?? "";
  const program = url.searchParams.get("program") ?? "";
  const image = url.searchParams.get("image") ?? "";
  const schoolId = url.searchParams.get("schoolId");
  if (!/^[a-z0-9._:-]{1,128}$/i.test(activityId) ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(posterId) ||
      !["spacetech", "central"].includes(sourceSystem) ||
      !programs.has(program) ||
      !/^[0-9a-f]{64}$/i.test(image) ||
      (sourceSystem === "spacetech" && program !== "spacetech") ||
      (sourceSystem === "central" && program === "spacetech") ||
      (schoolId !== null && !/^[1-9][0-9]{0,18}$/.test(schoolId))) {
    return json(400, { error: "invalid_request" });
  }

  const userClient = createClient(projectUrl, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !userData.user) return json(401, { error: "unauthorized" });

  const { data: permission, error: permissionError } = await userClient.rpc(
    "poster_activity_archive",
    {
      p_action: "media",
      p: {
        activityId,
        sourceSystem,
        posterId,
        program,
        hash: image,
        ...(schoolId ? { schoolId } : {}),
      },
    },
  );
  if (permissionError || permission?.allowed !== true) return json(403, { error: "denied" });

  const bucket = sourceSystem === "spacetech" ? "spacetech-posters" : "central-posters";
  const objectPath = schoolId
    ? sourceSystem === "spacetech"
      ? `schools/${schoolId}/${image}`
      : `schools/${program}/${schoolId}/${image}`
    : `${posterId}/${image}`;
  const serviceClient = createClient(projectUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: file, error: storageError } = await serviceClient.storage
    .from(bucket)
    .download(objectPath);
  if (storageError || !file) return json(404, { error: "not_found" });
  if (file.size > 10 * 1024 * 1024) return json(413, { error: "too_large" });
  const contentType = file.type.toLowerCase().split(";")[0];
  if (!allowedTypes.has(contentType)) return json(415, { error: "unsupported_media" });
  if (!await hasImageSignature(file, contentType)) return json(415, { error: "unsupported_media" });
  return new Response(file, {
    headers: {
      ...corsHeaders,
      "Content-Type": contentType,
      "Content-Disposition": "inline",
    },
  });
});
