import { useQuery } from "@tanstack/react-query";
import { getPublicFormBaseUrl } from "@/utils/urlUtils";

async function fetchPublicUrl(): Promise<string | null> {
  try {
    const res = await fetch("/api/config/public-url", { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { publicUrl?: unknown };
    return typeof body.publicUrl === "string" && body.publicUrl.trim()
      ? body.publicUrl.trim()
      : null;
  } catch {
    return null;
  }
}

export function usePublicBaseUrl(): string {
  const { data } = useQuery({
    queryKey: ["publicUrl"],
    queryFn: fetchPublicUrl,
    staleTime: 0,
    refetchInterval: 5_000,
    refetchOnWindowFocus: true,
    retry: false,
  });

  return getPublicFormBaseUrl(data);
}
