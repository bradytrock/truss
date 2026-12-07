/**
 * Marketing tables/RPCs from 20261207216000_marketing_social_drips.sql are not
 * in the checked-in database.types yet. Cast only at those call sites.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type MarketingDb = any;

export function marketingDb(client: unknown): MarketingDb {
  return client;
}
