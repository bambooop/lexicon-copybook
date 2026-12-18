import type { VocabEntry } from '../types/vocab';
import { VOCAB_PART_1 } from './vocabPart1';
import { VOCAB_PART_2 } from './vocabPart2';

export const VOCAB_ENTRIES: VocabEntry[] = [...VOCAB_PART_1, ...VOCAB_PART_2];

export const UNIT_TITLES: Record<1 | 2 | 3 | 4 | 5 | 6 | 7, string> = {
  1: 'Unit 1 · 假期与旅行',
  2: 'Unit 2 · 居家与日常',
  3: 'Unit 3 · 人物与比较',
  4: 'Unit 4 · 自然与生态',
  5: 'Unit 5 · 烹饪与饮食',
  6: 'Unit 6 · 职业与计划',
  7: 'Unit 7 · 未来与科技',
};
