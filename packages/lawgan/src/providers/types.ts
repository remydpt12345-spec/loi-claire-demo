export interface GenerateRequest { system: string; user: string; schema: Record<string, unknown>; maxTokens: number; signal?: AbortSignal }
export interface GenerateResult { json: unknown; tokensIn: number; tokensOut: number; model: string }

export type ProviderErrorCode = "timeout" | "provider_error" | "invalid_output" | "refusal";
export class ProviderError extends Error {
  constructor(public readonly code: ProviderErrorCode, message: string) { super(message); this.name = "ProviderError"; }
}

/** Couche d'abstraction des modèles : le moteur ne connaît que cette interface. */
export interface ModelProvider {
  readonly name: string;
  readonly model: string;
  /** Un fournisseur payant n'est appelé qu'après réservation de budget. */
  readonly paid: boolean;
  generate(req: GenerateRequest): Promise<GenerateResult>;
}
