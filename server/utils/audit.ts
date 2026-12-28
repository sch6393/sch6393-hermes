export interface AuditEntry {
  userId?: string | null
  actorType: 'user' | 'agent' | 'worker' | 'system'
  actorId?: string | null
  action: string
  targetType?: string | null
  targetId?: string | null
  metadata?: unknown
}

export async function writeAudit(entry: AuditEntry) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        actorType: entry.actorType,
        actorId: entry.actorId ?? null,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        metadata: entry.metadata === undefined ? undefined : JSON.parse(JSON.stringify(entry.metadata)),
      },
    })
  }
  catch (error) {
    console.error('[audit] failed to write audit log:', error)
  }
}
