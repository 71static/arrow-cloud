import 'server-only';
import { PrismaClient } from '@prisma/client';

/**
 * Prisma client singleton. In dev, Next's hot reload would otherwise spawn a new
 * client (and connection pool) on every edit, so we stash one on `globalThis`.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = db;
}
