import type { EnemyKind, Lane } from './model.ts';

type Raid = { lane: Lane; time: number; interval: number; kinds: EnemyKind[] };

const west = (time: number, interval: number, ...kinds: EnemyKind[]): Raid => ({ lane: 'west', time, interval, kinds });
const east = (time: number, interval: number, ...kinds: EnemyKind[]): Raid => ({ lane: 'east', time, interval, kinds });

export const campaignGroups: Readonly<Partial<Record<number, Raid[]>>> = {
  13: [
    west(1300, 1000, 'goblin', 'effigy', 'spider', 'bandit'), east(6800, 1050, 'wolf', 'wolf', 'spider', 'wolf'),
    west(20_000, 1050, 'effigy', 'goblin', 'spider', 'wolf'), east(25_000, 1120, 'specter', 'spider', 'wolf', 'specter'),
    west(36_000, 900, 'goblin', 'effigy', 'spider'), east(39_000, 900, 'wolf', 'spider', 'specter'),
  ],
  14: [
    east(1200, 850, 'spider', 'spider', 'wolf', 'spider', 'specter'), west(7600, 980, 'effigy', 'effigy', 'goblin', 'effigy'),
    east(18_000, 770, 'wolf', 'spider', 'spider', 'specter', 'spider'), west(24_000, 1020, 'effigy', 'effigy', 'goblin', 'spider'),
    east(35_000, 750, 'spider', 'specter', 'wolf', 'spider'), west(39_000, 1100, 'effigy', 'goblin', 'effigy'),
  ],
  15: [
    west(1400, 940, 'effigy', 'effigy', 'goblin', 'spider'), east(7200, 970, 'specter', 'spider', 'specter', 'specter', 'wolf'),
    west(16_000, 840, 'goblin', 'effigy', 'effigy', 'spider', 'effigy'), east(24_000, 820, 'specter', 'specter', 'spider', 'effigy', 'specter'),
    west(34_000, 850, 'effigy', 'goblin', 'goblin', 'effigy'), east(39_000, 870, 'specter', 'wolf', 'specter', 'spider'),
  ],
  16: [
    west(1400, 580, 'effigy', 'standard-bearer', 'goblin', 'spider', 'goblin'), east(7300, 900, 'specter', 'specter', 'spider', 'wolf'),
    west(17_500, 740, 'effigy', 'effigy', 'standard-bearer', 'goblin', 'spider'), east(25_000, 820, 'spider', 'specter', 'effigy', 'specter', 'spider'),
    west(35_200, 850, 'effigy', 'goblin', 'spider', 'effigy'), east(40_000, 850, 'wolf', 'specter', 'specter', 'spider'),
  ],
  17: [
    east(900, 680, 'effigy', 'effigy', 'standard-bearer', 'spider', 'specter', 'specter'), west(6700, 670, 'wolf', 'wolf', 'spider', 'goblin', 'wolf'),
    east(17_000, 750, 'effigy', 'specter', 'standard-bearer', 'spider', 'effigy'), west(25_000, 700, 'wolf', 'effigy', 'goblin', 'wolf', 'spider'),
    east(35_300, 750, 'specter', 'effigy', 'spider', 'specter'), west(41_800, 690, 'wolf', 'goblin', 'effigy', 'wolf'),
  ],
  18: [
    west(1100, 620, 'effigy', 'standard-bearer', 'effigy', 'goblin', 'spider', 'goblin'), east(7800, 700, 'specter', 'specter', 'standard-bearer', 'specter', 'wolf'),
    west(17_000, 700, 'effigy', 'goblin', 'effigy', 'spider', 'wolf'), east(24_300, 740, 'specter', 'effigy', 'standard-bearer', 'spider', 'specter'),
    west(34_700, 660, 'effigy', 'standard-bearer', 'goblin', 'spider', 'effigy'), east(41_000, 710, 'wolf', 'spider', 'specter', 'specter', 'effigy'),
  ],
  19: [
    east(1200, 760, 'specter', 'standard-bearer', 'specter', 'spider', 'effigy'), west(7200, 680, 'spider', 'wolf', 'spider', 'spider', 'effigy'),
    east(16_800, 770, 'effigy', 'specter', 'standard-bearer', 'specter', 'wolf', 'specter'), west(24_000, 650, 'effigy', 'spider', 'spider', 'goblin', 'spider'),
    east(33_200, 690, 'specter', 'standard-bearer', 'specter', 'spider', 'effigy'), west(41_600, 660, 'spider', 'effigy', 'goblin', 'spider', 'wolf'),
  ],
  20: [
    west(1100, 790, 'effigy', 'effigy', 'standard-bearer', 'effigy', 'goblin', 'effigy'), east(6500, 620, 'wolf', 'wolf', 'wolf', 'specter', 'wolf'),
    west(15_900, 750, 'effigy', 'goblin', 'effigy', 'effigy', 'spider', 'effigy'), east(24_000, 650, 'spider', 'wolf', 'wolf', 'specter', 'standard-bearer'),
    west(33_000, 700, 'effigy', 'effigy', 'standard-bearer', 'effigy', 'goblin', 'effigy'), east(41_200, 660, 'wolf', 'specter', 'wolf', 'spider', 'specter'),
  ],
  21: [
    east(1000, 730, 'wolf', 'spider', 'specter'), west(5700, 680, 'effigy', 'effigy', 'standard-bearer', 'goblin', 'spider', 'wolf', 'effigy'),
    east(16_000, 690, 'specter', 'effigy', 'standard-bearer', 'specter', 'spider', 'specter'), west(23_500, 650, 'goblin', 'effigy', 'effigy', 'spider', 'goblin', 'wolf'),
    west(32_000, 680, 'effigy', 'standard-bearer', 'effigy', 'goblin', 'spider'), east(41_000, 660, 'specter', 'wolf', 'specter', 'spider', 'specter', 'effigy'),
  ],
  22: [
    west(1000, 630, 'effigy', 'standard-bearer', 'effigy', 'goblin', 'spider', 'effigy'), east(3200, 650, 'specter', 'standard-bearer', 'spider', 'specter', 'effigy', 'specter'),
    west(16_000, 670, 'goblin', 'effigy', 'spider', 'goblin', 'wolf'), east(21_800, 690, 'spider', 'specter', 'effigy', 'specter', 'spider'),
    west(33_500, 680, 'effigy', 'standard-bearer', 'goblin', 'effigy', 'spider', 'effigy'), east(38_200, 640, 'specter', 'standard-bearer', 'specter', 'effigy', 'spider', 'wolf'),
  ],
  23: [
    east(1000, 650, 'spider', 'specter', 'standard-bearer', 'effigy', 'specter', 'wolf'), west(7400, 620, 'effigy', 'standard-bearer', 'effigy', 'goblin', 'effigy', 'spider'),
    east(16_500, 680, 'specter', 'effigy', 'specter', 'spider', 'wolf', 'specter'), west(24_000, 620, 'effigy', 'goblin', 'standard-bearer', 'effigy', 'wolf', 'spider'),
    east(32_000, 650, 'specter', 'standard-bearer', 'effigy', 'specter', 'wolf', 'specter'), west(39_300, 640, 'effigy', 'goblin', 'specter', 'specter', 'effigy', 'spider'),
  ],
  24: [
    west(1400, 680, 'effigy', 'effigy', 'goblin', 'spider', 'goblin'), east(6000, 650, 'specter', 'effigy', 'standard-bearer', 'specter', 'spider'),
    west(15_500, 700, 'effigy', 'standard-bearer', 'goblin-king', 'effigy', 'goblin', 'effigy'), east(23_000, 650, 'specter', 'spider', 'effigy', 'specter', 'wolf', 'specter'),
    west(32_500, 690, 'effigy', 'goblin', 'effigy', 'spider', 'goblin', 'effigy'), east(40_000, 650, 'specter', 'effigy', 'standard-bearer', 'specter', 'spider', 'specter'),
  ],
};
