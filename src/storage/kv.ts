// A small key-value port so services can be tested with an in-memory store
// and run on Forge KVS in production. No business logic here.

export interface KvEntry<T> {
  key: string;
  value: T;
}

export type TxOp = { type: 'set'; key: string; value: unknown } | { type: 'delete'; key: string };

export interface Kv {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  /** Creates the key only if it does not exist. Returns false if it already existed. */
  create<T>(key: string, value: T, ttlSeconds?: number): Promise<boolean>;
  delete(key: string): Promise<void>;
  list<T>(prefix: string): Promise<KvEntry<T>[]>;
  /** All-or-nothing write of up to 25 operations, each key used once. */
  transact(ops: TxOp[]): Promise<void>;
}

export const MAX_TX_OPS = 25;

/** Forge KVS accepts only these characters in a key, at most 500 of them. */
export const KEY_PATTERN = /^(?!\s+$)[a-zA-Z0-9:._\s#-]+$/;
export const MAX_KEY_LENGTH = 500;

/** Turns any text into a valid key part: disallowed characters become "_". */
export function keyPart(text: string): string {
  return text.replace(/[^a-zA-Z0-9:._#-]/g, '_');
}

function checkKey(key: string) {
  if (!KEY_PATTERN.test(key) || key.length > MAX_KEY_LENGTH) throw new Error(`Invalid storage key: ${key}`);
}

/** Splits operations into transactions of at most 25. Each chunk is atomic; the whole set is not. */
export async function transactChunked(kv: Kv, ops: TxOp[]): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_TX_OPS) {
    await kv.transact(ops.slice(i, i + MAX_TX_OPS));
  }
}

export class MemoryKv implements Kv {
  data = new Map<string, unknown>();
  async get<T>(key: string) {
    const v = this.data.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async set<T>(key: string, value: T) {
    checkKey(key);
    this.data.set(key, structuredClone(value));
  }
  async create<T>(key: string, value: T) {
    checkKey(key);
    if (this.data.has(key)) return false;
    this.data.set(key, structuredClone(value));
    return true;
  }
  async delete(key: string) {
    this.data.delete(key);
  }
  async list<T>(prefix: string) {
    return [...this.data.entries()]
      .filter(([k]) => k.startsWith(prefix))
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => ({ key, value: structuredClone(value) as T }));
  }
  async transact(ops: TxOp[]) {
    if (ops.length > MAX_TX_OPS) throw new Error('Too many operations in one transaction');
    const keys = new Set<string>();
    for (const op of ops) {
      checkKey(op.key);
      if (keys.has(op.key)) throw new Error(`Key used twice in one transaction: ${op.key}`);
      keys.add(op.key);
    }
    for (const op of ops) {
      if (op.type === 'set') this.data.set(op.key, structuredClone(op.value));
      else this.data.delete(op.key);
    }
  }
}
