import type { Env } from "@loi-claire/config/env";
import { AnthropicProvider } from "./providers/anthropic.ts";
import { MistralProvider } from "./providers/mistral.ts";
import type { ModelProvider } from "./providers/types.ts";

/**
 * Fournisseurs à partir de la configuration. `none` (défaut) → liste vide → mode extractif gratuit.
 * La configuration elle-même refuse un fournisseur payant sans clé ou sans budget (packages/config).
 */
export function providersFromEnv(env: Env): ModelProvider[] {
  const make = (name: Env["LAWGAN_PROVIDER"], model?: string): ModelProvider | null => {
    if (name === "anthropic" && env.ANTHROPIC_API_KEY) return new AnthropicProvider(env.ANTHROPIC_API_KEY, model ?? "claude-opus-5-5", env.LAWGAN_EFFORT);
    if (name === "mistral" && env.MISTRAL_API_KEY) return new MistralProvider(env.MISTRAL_API_KEY, model ?? "mistral-large-latest");
    return null;
  };
  return [make(env.LAWGAN_PROVIDER, env.LAWGAN_MODEL), make(env.LAWGAN_FALLBACK_PROVIDER, env.LAWGAN_FALLBACK_MODEL)].filter((p): p is ModelProvider => !!p);
}
