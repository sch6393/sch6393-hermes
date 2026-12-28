/** 사용자 레이어(페르소나/지식)를 시스템 프롬프트에 주입할 텍스트로 만든다. */
export async function getEnabledLayersText(userId: string): Promise<string> {
  const layers = await prisma.userLayer.findMany({
    where: { userId, enabled: true },
    orderBy: { createdAt: 'asc' },
    select: { name: true, content: true },
  })

  if (layers.length === 0) return ''

  return [
    '## 사용자 레이어 (사용자가 직접 정의한 지침/지식 — 항상 지킨다)',
    ...layers.map(layer => `### ${layer.name}\n${layer.content.trim()}`),
  ].join('\n\n')
}
