import { db } from '../db/index.ts';
import { auditLogs, notifications } from '../db/schema.ts';

type DbExecutor = Pick<typeof db, 'insert'>;

export async function recordAuditLog(
  executor: DbExecutor,
  params: {
    userId?: number | null;
    userName?: string;
    action: string;
    entityType: string;
    entityId?: number | null;
    details?: string;
  }
): Promise<void> {
  try {
    await executor.insert(auditLogs).values({
      userId: params.userId ?? null,
      userName: params.userName ?? 'System',
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      details: params.details ?? '',
    });
  } catch (error) {
    console.error('Failed to write audit log:', error);
  }
}

export async function createNotification(
  executor: DbExecutor,
  params: {
    type:
      | 'ORDER_READY'
      | 'ORDER_OVERDUE'
      | 'LOW_STOCK'
      | 'UNPAID_ORDER'
      | 'PAYMENT_RECORDED';
    title: string;
    message: string;
    referenceType?: string;
    referenceId?: number | null;
  }
): Promise<void> {
  try {
    await executor.insert(notifications).values({
      type: params.type,
      title: params.title,
      message: params.message,
      referenceType: params.referenceType ?? '',
      referenceId: params.referenceId ?? null,
      isRead: false,
    });
  } catch (error) {
    console.error('Failed to write notification:', error);
  }
}
