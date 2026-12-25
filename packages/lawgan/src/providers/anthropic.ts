import Anthropic from "@anthropic-ai/sdk";
import { ProviderError, type GenerateRequest, type GenerateResult, type ModelProvider } from "./types.ts";

/**
 * Fournisseur principal : Claude (Anthropic), via le SDK officiel.
 *  - sortie structurée (schéma JSON) : la réponse est analysable ou rejetée, jamais « devinée » ;
 *  - repli côté serveur activé (`fallbacks: "default"`) : si le modèle refuse pour une raison de classification,
 *    Anthropic réessaie sur un modèle de repli adapté ; le modèle réellement servi est relevé dans `model` ;
 *  - un refus (`stop_reason: "refusal"`) ou une réponse tronquée n'est jamais affiché ;
 *  - un seul nouvel essai réseau, délai maximal borné : aucune boucle incontrôlée.
 * Aucun appel n'a lieu sans clé ET sans budget réservé (voir costs.ts).
 */
export class AnthropicProvider implements ModelProvider {
  readonly name = "anthropic";
  readonly paid = true;
  private client: Anthropic;
  constructor(apiKey: string, readonly model = "claude-opus-5-5", private effort: "low" | "medium" | "high" = "medium", timeoutMs = 60_000, baseURL?: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 1, timeout: timeoutMs, ...(baseURL ? { baseURL } : {}) });
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    let res;
    try {
      res = await this.client.beta.messages.create({
        model: this.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: [{ role: "user", content: req.user }],
        output_config: { effort: this.effort, format: { type: "json_schema", schema: req.schema } },
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      }, { signal: req.signal });
    } catch (e) {
      if (e instanceof Anthropic.APIConnectionTimeoutError) throw new ProviderError("timeout", "Délai dépassé");
      if (e instanceof Anthropic.APIError) throw new ProviderError("provider_error", `Erreur du fournisseur (${e.status ?? "réseau"})`);
      throw new ProviderError("provider_error", "Erreur du fournisseur");
    }
    const usage = { tokensIn: res.usage.input_tokens ?? 0, tokensOut: res.usage.output_tokens ?? 0, model: res.model };
    if (res.stop_reason === "refusal") throw Object.assign(new ProviderError("refusal", "Refus du modèle"), usage);
    if (res.stop_reason === "max_tokens") throw Object.assign(new ProviderError("invalid_output", "Réponse tronquée"), usage);
    const text = res.content.filter((b) => b.type === "text").map((b) => ("text" in b ? b.text : "")).join("");
    try {
      return { json: JSON.parse(text), ...usage };
    } catch {
      throw Object.assign(new ProviderError("invalid_output", "Sortie non conforme"), usage);
    }
  }
}
