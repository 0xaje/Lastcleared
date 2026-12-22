// Forge KVS implementation of the Kv port.
import { kvs, WhereConditions } from '@forge/kvs';
import type { Kv, KvEntry, TxOp } from './kv';

export class ForgeKv implements Kv {
  async get<T>(key: string): Promise<T | undefined> {
    const v = await kvs.get<T>(key);
    return v === undefined || v === null ? undefined : v;
  }

  async set<T>(key: string, value: T): Promise<void> {
    await kvs.set(key, value);
  }

  async create<T>(key: string, value: T, ttlSeconds?: number): Promise<boolean> {
    try {
      await kvs.set(key, value, {
        keyPolicy: 'FAIL_IF_EXISTS',
        ...(ttlSeconds ? { ttl: { unit: 'SECONDS' as const, value: ttlSeconds } } : {}),
      });
      return true;
    } catch (error) {
      // The key already exists. Confirm, so a network error is not mistaken for a conflict.
      const existing = await kvs.get(key);
      if (existing !== undefined && existing !== null) return false;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await kvs.delete(key);
  }

  async list<T>(prefix: string): Promise<KvEntry<T>[]> {
    const out: KvEntry<T>[] = [];
    let cursor: string | undefined;
    do {
      let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
      if (cursor) q = q.cursor(cursor);
      const page = await q.getMany<T>();
      for (const r of page.results) out.push({ key: r.key, value: r.value });
      cursor = page.nextCursor;
    } while (cursor);
    return out;
  }

  async transact(ops: TxOp[]): Promise<void> {
    if (ops.length === 0) return;
    let tx = kvs.transact();
    for (const op of ops) {
      tx = op.type === 'set' ? tx.set(op.key, op.value) : tx.delete(op.key);
    }
    await tx.execute();
  }
}
