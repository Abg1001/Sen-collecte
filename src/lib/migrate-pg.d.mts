export function cleanUrl(url: string): string;
export function migratePg(o: { ownerUrl: string; appUrl?: string; dir?: string; log?: (...a: unknown[]) => void }): Promise<number>;
