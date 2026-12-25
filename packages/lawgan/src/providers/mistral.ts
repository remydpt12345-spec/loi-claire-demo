import { ProviderError, type GenerateRequest, type GenerateResult, type ModelProvider } from "./types.ts";

/**
 * Fournisseur secondaire : Mistral (API « chat completions », sortie au format JSON imposé par schéma).
 * ATTENTION : adaptateur écrit d'après la documentation publique, testé uniquement contre un faux serveur local.
 * Il n'a jamais été appelé sur le service réel (aucune clé, aucune dépense autorisée). Son prix doit être
 * fourni par LAWGAN_PRICES, sinon le moteur refuse de l'appeler.
 */
export class MistralProvider implements ModelProvider {
  readonly name = "mistral";
  readonly paid = true;
  constructor(private apiKey: string, readonly model = "mistral-large-latest", private endpoint = "https://api.mistral.ai/v1/chat/completions", private timeoutMs = 60_000) {}

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    req.signal?.addEventListener("abort", () => ctl.abort());
    let res: Response;
    try {
      res = await fetch(this.endpoint, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model, max_tokens: req.maxTokens, temperature: 0,
          messages: [{ role: "system", content: req.system }, { role: "user", content: req.user }],
          response_format: { type: "json_schema", json_schema: { name: "lawgan_answer", schema: req.schema, strict: true } },
        }),
      });
    } catch (e) {
      throw new ProviderError((e as Error).name === "AbortError" ? "timeout" : "provider_error", "Fournisseur injoignable");
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new ProviderError("provider_error", `Erreur du fournisseur (${res.status})`);
    const body = (await res.json().catch(() => null)) as { model?: string; choices?: { finish_reason?: string; message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } } | null;
    const usage = { tokensIn: body?.usage?.prompt_tokens ?? 0, tokensOut: body?.usage?.completion_tokens ?? 0, model: body?.model ?? this.model };
    const choice = body?.choices?.[0];
    if (!choice || choice.finish_reason === "length") throw Object.assign(new ProviderError("invalid_output", "Réponse tronquée ou absente"), usage);
    try {
      return { json: JSON.parse(choice.message?.content ?? ""), ...usage };
    } catch {
      throw Object.assign(new ProviderError("invalid_output", "Sortie non conforme"), usage);
    }
  }
}
