import type { TrackDefinition, TrackSchedulePreset, TrackSide, TrackSpace } from './types.js';

const TILE_CYCLE: Array<'pink' | 'yellow' | 'green' | 'blue' | 'red'> = [
  'pink',
  'yellow',
  'green',
  'blue',
  'red',
];

function buildMildMile(): TrackDefinition {
  const spaces: TrackSpace[] = [];
  for (let i = 0; i <= 30; i++) {
    if (i === 0) {
      spaces.push({ index: 0, type: 'start', color: 'start', label: 'START' });
    } else if (i === 30) {
      spaces.push({ index: 30, type: 'finish', color: 'finish', label: 'FINISH' });
    } else {
      const color = TILE_CYCLE[(i - 1) % TILE_CYCLE.length];
      const milestone = i % 5 === 0 ? i : undefined;
      spaces.push({ index: i, type: 'normal', color, milestone });
    }
  }
  return {
    id: 'mild',
    name: 'Mild Mile',
    subtitle: 'Pure racer-power chaos — no track hazards',
    length: 30,
    corner1Index: 12,
    corner2Index: 15,
    spaces,
  };
}

function buildWildWilds(): TrackDefinition {
  const specials: Record<number, Pick<TrackSpace, 'type' | 'arrowDelta' | 'label'>> = {
    3: { type: 'star', label: '★ +1' },
    5: { type: 'arrow', arrowDelta: 3, label: '+3' },
    7: { type: 'trip', label: 'TRIP!' },
    10: { type: 'star', label: '★ +1' },
    12: { type: 'arrow', arrowDelta: 2, label: '+2' },
    14: { type: 'arrow', arrowDelta: -2, label: '-2' },
    16: { type: 'trip', label: 'TRIP!' },
    18: { type: 'star', label: '★ +1' },
    20: { type: 'arrow', arrowDelta: 3, label: '+3' },
    22: { type: 'arrow', arrowDelta: -3, label: '-3' },
    24: { type: 'star', label: '★ +1' },
    26: { type: 'trip', label: 'TRIP!' },
    28: { type: 'arrow', arrowDelta: -2, label: '-2' },
  };

  const spaces: TrackSpace[] = [];
  for (let i = 0; i <= 30; i++) {
    if (i === 0) {
      spaces.push({ index: 0, type: 'start', color: 'start', label: 'START' });
    } else if (i === 30) {
      spaces.push({ index: 30, type: 'finish', color: 'finish', label: 'FINISH' });
    } else {
      const color = TILE_CYCLE[(i - 1) % TILE_CYCLE.length];
      const milestone = i % 5 === 0 ? i : undefined;
      const spec = specials[i];
      spaces.push({
        index: i,
        type: spec?.type ?? 'normal',
        color,
        milestone,
        arrowDelta: spec?.arrowDelta,
        label: spec?.label,
      });
    }
  }
  return {
    id: 'wild',
    name: 'Wild Wilds',
    subtitle: 'Boost arrows, gust knockbacks, trip rocks & bronze stars',
    length: 30,
    corner1Index: 12,
    corner2Index: 15,
    spaces,
  };
}

export const TRACKS: Record<TrackSide, TrackDefinition> = {
  mild: buildMildMile(),
  wild: buildWildWilds(),
};

export function getTrackOrder(preset: TrackSchedulePreset): TrackSide[] {
  switch (preset) {
    case 'all_mild':
      return ['mild', 'mild', 'mild', 'mild'];
    case 'all_wild':
      return ['wild', 'wild', 'wild', 'wild'];
    case 'wild_first':
      return ['wild', 'mild', 'wild', 'mild'];
    case 'standard':
    default:
      return ['mild', 'wild', 'mild', 'wild'];
  }
}

export const DEFAULT_GOLD_STACK = [3, 4, 4, 5];
export const DEFAULT_SILVER_STACK = [1, 2, 2, 3];
