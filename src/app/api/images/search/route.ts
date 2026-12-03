import { NextResponse } from "next/server";
import { jsonError, requireTeacherApi } from "@/lib/api/http";

interface WikimediaPage {
  title?: string;
  imageinfo?: {
    thumburl?: string;
    url?: string;
    descriptionurl?: string;
  }[];
}

export async function GET(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.ok) return auth.response;

  const url = new URL(request.url);
  const query = url.searchParams.get("q")?.trim() || "";
  if (query.length < 2) {
    return jsonError("Informe um termo de busca com ao menos 2 caracteres.", 400);
  }

  try {
    const apiUrl = new URL("https://commons.wikimedia.org/w/api.php");
    apiUrl.searchParams.set("action", "query");
    apiUrl.searchParams.set("generator", "search");
    apiUrl.searchParams.set("gsrnamespace", "6");
    apiUrl.searchParams.set("gsrsearch", `${query} filetype:bitmap`);
    apiUrl.searchParams.set("gsrlimit", "8");
    apiUrl.searchParams.set("prop", "imageinfo");
    apiUrl.searchParams.set("iiprop", "url|mime");
    apiUrl.searchParams.set("iiurlwidth", "800");
    apiUrl.searchParams.set("format", "json");
    apiUrl.searchParams.set("origin", "*");

    const res = await fetch(apiUrl.toString(), {
      headers: { "User-Agent": "PersonSchool/1.0 (https://personschool.vercel.app)" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return NextResponse.json({ results: [] });
    }

    const data = (await res.json()) as {
      query?: { pages?: Record<string, WikimediaPage> };
    };
    const pages = Object.values(data.query?.pages || {});
    const results = pages
      .map((p) => {
        const info = p.imageinfo?.[0];
        const imageUrl = info?.thumburl || info?.url || "";
        if (!imageUrl.startsWith("https://")) return null;
        const cleanTitle = (p.title || "Imagem didática")
          .replace(/^File:/i, "")
          .replace(/\.[a-z0-9]+$/i, "");
        return {
          title: cleanTitle,
          imageUrl,
          sourceUrl: info?.descriptionurl || imageUrl,
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .slice(0, 6);

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json({ results: [] });
  }
}
