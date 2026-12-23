import type { RacerId } from '@magical-athlete/shared';

const modules = import.meta.glob('../assets/cards/*.jpg', {
  eager: true,
  import: 'default',
}) as Record<string, string>;

export const CARD_ART: Partial<Record<RacerId, string>> = Object.fromEntries(
  Object.entries(modules).map(([path, url]) => {
    const file = path.split('/').pop() ?? '';
    const id = file.replace(/\.jpg$/i, '') as RacerId;
    return [id, url];
  }),
);

export function getCardArt(racerId: RacerId): string | undefined {
  return CARD_ART[racerId];
}
