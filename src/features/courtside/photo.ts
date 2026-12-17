import { supabase } from "@/integrations/supabase/client";

// Shrinks a chosen photo in memory for a one-off read. Nothing is stored: not on
// this device, not in the cloud. The copy is gone when the request finishes.
export async function photoToBase64(file: File): Promise<string> {
  if (file.size > 20 * 1024 * 1024) throw new Error("That photo is over 20 MB. Choose a smaller one.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This photo format can’t be opened here. Choose a JPEG, PNG or WebP photo, or take a screenshot of it.");
  }
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

/** Calls one of the app's existing server functions and returns its data, or throws its plain-language reason. */
export async function callFunction<T>(name: string, body: object, fallback: string): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error || data?.error) {
    let message = typeof data?.error === "string" ? data.error : "";
    try {
      message ||= (await (error as { context?: Response }).context?.json())?.error ?? "";
    } catch {
      /* no readable reason */
    }
    throw new Error(message || fallback);
  }
  return data as T;
}
