export const DEFAULT_SHOP_ID = 'velangini-medicals';

export function getShopId(): string {
  return DEFAULT_SHOP_ID;
}

export function shopPath(shopId: string, collection: string, ...segments: Array<string | undefined>): string {
  return ['shops', shopId, collection, ...segments].filter(Boolean).join('/');
}

export function shopCollection(shopId: string, collection: string): string {
  return shopPath(shopId, collection);
}
