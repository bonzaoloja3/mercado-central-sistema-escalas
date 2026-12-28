import { AsyncLocalStorage } from "node:async_hooks";

const tenantStorage = new AsyncLocalStorage<string>();

export function runWithStore<T>(storeId: string, callback: () => T): T {
  return tenantStorage.run(storeId, callback);
}

export function getCurrentStoreId(): string | undefined {
  return tenantStorage.getStore();
}
