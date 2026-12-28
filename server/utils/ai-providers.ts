import type { AiModelConfig, AiProvider } from '@prisma/client'

/** API 응답용 Provider DTO — 키 원문/암호문은 절대 포함하지 않는다. */
export function toPublicProvider(provider: AiProvider & { modelConfigs: AiModelConfig[] }) {
  return {
    id: provider.id,
    name: provider.name,
    kind: provider.kind,
    baseUrl: provider.baseUrl,
    enabled: provider.enabled,
    hasKey: !!provider.apiKeyEncrypted,
    keyHint: provider.keyHint,
    secretRef: provider.secretRef,
    models: provider.modelConfigs
      .map(model => ({
        id: model.id,
        model: model.model,
        displayName: model.displayName,
        isDefault: model.isDefault,
        enabled: model.enabled,
      }))
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault)),
    createdAt: provider.createdAt,
  }
}
