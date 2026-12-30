type Receipt = { id: string; total: number; ownerId: string | null; cartRefreshWarning?: string };

let latest: Receipt | null = null;

export function rememberReceipt(receipt: Receipt): void {
  latest = receipt;
}

export function receiptFor(id: string | null, ownerId: string | null): Receipt | null {
  return latest?.id === id && latest.ownerId === ownerId ? latest : null;
}

export function clearReceipt(all: boolean, ownerId: string | null = null): void {
  if (all || latest?.ownerId !== ownerId) latest = null;
}
