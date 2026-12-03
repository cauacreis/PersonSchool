export interface AiFetchOptions {
  url: string;
  method?: "POST" | "GET" | "PATCH" | "PUT";
  body?: unknown;
  onRetryStatus?: (attempt: number, maxAttempts: number) => void;
}

export async function fetchAiWithRetry<T = Record<string, unknown>>(
  options: AiFetchOptions
): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(options.url, {
        method: options.method || "POST",
        headers:
          options.body !== undefined
            ? { "Content-Type": "application/json" }
            : undefined,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });

      const data = (await res.json().catch(() => ({}))) as T & {
        error?: string;
      };

      const isTransient =
        res.status === 429 ||
        res.status === 502 ||
        res.status === 503 ||
        res.status === 504 ||
        (res.status === 500 &&
          typeof data.error === "string" &&
          /(alta demanda|ocupad|temporári|tentativas|high demand|timeout)/i.test(
            data.error
          ));

      if (!res.ok && isTransient && attempt < maxAttempts) {
        options.onRetryStatus?.(attempt + 1, maxAttempts);
        await new Promise((r) => setTimeout(r, 1200 * attempt));
        continue;
      }

      return { ok: res.ok, status: res.status, data };
    } catch {
      if (attempt < maxAttempts) {
        options.onRetryStatus?.(attempt + 1, maxAttempts);
        await new Promise((r) => setTimeout(r, 1200 * attempt));
        continue;
      }
      return {
        ok: false,
        status: 500,
        data: {
          error:
            "Falha de conexão com o servidor após novas tentativas. Verifique sua internet e tente novamente.",
        } as T & { error?: string },
      };
    }
  }

  return {
    ok: false,
    status: 500,
    data: {
      error: "Não foi possível concluir a solicitação no momento.",
    } as T & { error?: string },
  };
}
