import { ProviderError, type GenerateRequest, type GenerateResult, type ModelProvider } from "./types.ts";

/**
 * Fournisseur SCRIPTÉ, pour les tests et le banc d'essai uniquement : il rejoue une sortie écrite à l'avance (y compris
 * des sorties fautives : article inventé, délai inventé, injection) afin de prouver que la vérification les arrête.
 * Il n'est jamais présenté comme un modèle réel.
 */
export class ScriptedProvider implements ModelProvider {
  readonly name = "scripted";
  readonly paid: boolean;
  calls: GenerateRequest[] = [];
  constructor(private script: (req: GenerateRequest) => unknown | ProviderError, readonly model = "scripted-test", paid = false, private tokens = { in: 1000, out: 300 }) {
    this.paid = paid;
  }
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    this.calls.push(req);
    const out = this.script(req);
    if (out instanceof ProviderError) throw out;
    return { json: out, tokensIn: this.tokens.in, tokensOut: this.tokens.out, model: this.model };
  }
}
