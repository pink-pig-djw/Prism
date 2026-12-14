"use client";

/**
 * 聊天记录和设置的持久化存储。
 *
 * 以前存在 localStorage 里，浏览器一般只给约 5MB，写满后新内容会悄悄保存失败。
 * 现在改存 IndexedDB（容量通常是磁盘空间的一定比例，远大于 5MB）：
 * - 第一次读取时，如果 IndexedDB 里还没有数据，就从 localStorage 读取旧数据，写入成功后再删除旧数据；
 * - 浏览器不支持 IndexedDB 时（极少数隐私模式），退回 localStorage；
 * - 写入做了防抖：流式输出时每秒有几十次状态更新，不必每次都完整保存；
 * - 读取完成之前不写入，避免用空状态覆盖已保存的记录；
 * - 保存失败时调用 onError，由界面提示用户导出备份。
 */
import type { StateStorage } from "zustand/middleware";

const DB_NAME = "prism-state";
const STORE = "kv";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB blocked"));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function idb<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
      }),
  );
}

function readLocal(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}

function removeLocal(name: string) {
  try {
    localStorage.removeItem(name);
  } catch {
    // 忽略
  }
}

export function persistentStorage(onError: (err: unknown) => void, delay = 500): StateStorage {
  /** 读取完成之前为 false，期间的写入直接丢弃（读取完成后 zustand 会立刻用合并后的状态再写一次） */
  let ready = false;
  /** IndexedDB 不可用时退回 localStorage */
  let useLocal = false;
  /** 旧数据还在 localStorage 里，等第一次成功写入 IndexedDB 后删除 */
  let legacyKey: string | null = null;

  let pending: [string, string] | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const write = async (name: string, value: string) => {
    try {
      if (useLocal) {
        localStorage.setItem(name, value);
        return;
      }
      await idb("readwrite", (s) => s.put(value, name));
      if (legacyKey === name) {
        removeLocal(name);
        legacyKey = null;
      }
    } catch (err) {
      onError(err);
    }
  };

  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!pending) return;
    const [name, value] = pending;
    pending = null;
    void write(name, value);
  };

  if (typeof window !== "undefined") {
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  }

  return {
    getItem: async (name) => {
      try {
        const stored = await idb<string | undefined>("readonly", (s) => s.get(name) as IDBRequest<string | undefined>);
        if (typeof stored === "string") return stored;
        const legacy = readLocal(name);
        if (legacy !== null) legacyKey = name;
        return legacy;
      } catch {
        useLocal = true;
        return readLocal(name);
      } finally {
        ready = true;
      }
    },
    setItem: (name, value) => {
      if (!ready) return;
      pending = [name, value];
      if (!timer) timer = setTimeout(flush, delay);
    },
    removeItem: async (name) => {
      pending = null;
      removeLocal(name);
      if (!useLocal) await idb("readwrite", (s) => s.delete(name)).catch(() => {});
    },
  };
}
