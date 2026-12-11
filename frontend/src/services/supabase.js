import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const supabase = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Upload an image or 3D mesh file directly to Supabase private storage
 * via a short-lived signed upload URL minted by FastAPI.
 */
export async function uploadToPrivateSignedUrl({ objectPath, token, signedUrl, file }) {
  const contentType = file.type || "image/jpeg";

  if (supabase && token) {
    const { data, error } = await supabase.storage
      .from("hair-scans")
      .uploadToSignedUrl(objectPath, token, file, {
        contentType,
        upsert: true,
      });
    if (!error) {
      return data?.path || objectPath;
    }
  }

  const response = await fetch(signedUrl, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
    },
    body: file,
  });

  if (!response.ok) {
    throw new Error(`Storage upload failed (${response.status}). Please retry.`);
  }

  return objectPath;
}
