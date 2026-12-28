import { createError } from 'h3'

export interface ToolDefinition {
  executor: string
  description: string
  requiredCapabilities: string[]
}

export const TOOL_REGISTRY: Record<string, ToolDefinition> = {
  echo: {
    executor: 'echo',
    description: '연결 테스트용 도구. 전달한 메시지를 그대로 반환한다.',
    requiredCapabilities: ['echo'],
  },
  hermes: {
    executor: 'hermes',
    description: 'PC Worker의 Hermes CLI에 프롬프트를 실행시키고 결과 텍스트를 돌려받는다.',
    requiredCapabilities: ['hermes'],
  },
}

export function getTool(executor: string): ToolDefinition {
  const tool = TOOL_REGISTRY[executor]
  if (!tool) {
    throw createError({ statusCode: 400, statusMessage: `Unknown tool: ${executor}` })
  }
  return tool
}

export function toolCatalogText(): string {
  return Object.values(TOOL_REGISTRY)
    .map(tool => `- ${tool.executor}: ${tool.description}`)
    .join('\n')
}
