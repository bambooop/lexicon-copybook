import { VOCAB_PART_1 } from '../src/data/vocabPart1.ts';
import { VOCAB_PART_2 } from '../src/data/vocabPart2.ts';
import { computeBudgetSummary } from '../src/utils/budgetEngine.ts';

const VOCAB_ENTRIES = [...VOCAB_PART_1, ...VOCAB_PART_2];

const ids = new Set();
const terms = new Set();
const errors = [];

for (const e of VOCAB_ENTRIES) {
  if (ids.has(e.id)) errors.push(`Duplicate id: ${e.id}`);
  ids.add(e.id);

  const norm = e.term.toLowerCase().trim();
  if (terms.has(norm)) errors.push(`Duplicate term: ${e.term}`);
  terms.add(norm);

  if (e.unit < 1 || e.unit > 7) errors.push(`Invalid unit for ${e.id}: ${e.unit}`);
  if (!e.meaning || e.meaning.trim().length === 0) errors.push(`Missing meaning: ${e.id}`);
  if (e.defaultTier === 20 && !e.isSyllabusCore) {
    errors.push(`×20 word is not syllabus core: ${e.term}`);
  }
  if (e.trapSubstring && !e.term.toLowerCase().includes(e.trapSubstring.toLowerCase())) {
    errors.push(`trapSubstring "${e.trapSubstring}" not found in "${e.term}"`);
  }
}

const summary = computeBudgetSummary(VOCAB_ENTRIES, {}, {}, 'standard');

console.log('=== LEXICON Unit 1–7 Dataset Audit ===');
console.log(`Total entries (incl. filtered pool): ${VOCAB_ENTRIES.length}`);
console.log(`Active curated entries: ${summary.totalActiveWords} (Filtered pool: ${summary.filteredCount})`);
console.log(`  ×20 攻坚: ${summary.tiers[20].count} 项 (${summary.tiers[20].totalCopies} 遍) -> ${summary.tiers[20].estimatedMinutes} 分钟`);
console.log(`  ×5  核心: ${summary.tiers[5].count} 项 (${summary.tiers[5].totalCopies} 遍) -> ${summary.tiers[5].estimatedMinutes} 分钟`);
console.log(`  ×1  过眼: ${summary.tiers[1].count} 项 (${summary.tiers[1].totalCopies} 遍) -> ${summary.tiers[1].estimatedMinutes} 分钟`);
console.log(`  纯手写合计: ${summary.activeWritingMinutes} 分钟 (${summary.totalCopies} 遍)`);
console.log(`  微休 + 抽测: ${summary.restMinutes} + ${summary.dictationMinutes} = ${summary.restMinutes + summary.dictationMinutes} 分钟`);
console.log(`  总计预算: ${summary.grandTotalMinutes} 分钟 (目标: 180 分钟)`);

// Per-unit breakdown
console.log('\n=== Per-Unit Distribution ===');
for (let u = 1; u <= 7; u++) {
  const unitItems = VOCAB_ENTRIES.filter((x) => x.unit === u);
  const c20 = unitItems.filter((x) => x.defaultTier === 20).length;
  const c5 = unitItems.filter((x) => x.defaultTier === 5).length;
  const c1 = unitItems.filter((x) => x.defaultTier === 1).length;
  const c0 = unitItems.filter((x) => x.defaultTier === 0).length;
  console.log(`  Unit ${u}: ×20=${c20}, ×5=${c5}, ×1=${c1}, pool=${c0}`);
}

if (errors.length > 0) {
  console.error('\nERRORS FOUND:');
  errors.forEach((err) => console.error(' -', err));
  process.exit(1);
}

if (summary.grandTotalMinutes < 172 || summary.grandTotalMinutes > 188) {
  console.warn(`\nWARNING: Grand total ${summary.grandTotalMinutes}m is slightly outside 172-188m target window.`);
  process.exit(2);
}

console.log('\nALL DATA CHECKS PASSED!');
