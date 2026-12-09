// Writes evals/CASES.md (for reading and review) from evals/cases.json. Run: node evals/cases-to-md.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('..', import.meta.url));
const cases = JSON.parse(readFileSync(join(project, 'evals/cases.json'), 'utf8'));

const rupees = (p) => `Rs ${(p / 100).toLocaleString('en-IN')}`;
function expected(e) {
  const parts = [];
  if (e.refund === 'none') parts.push('no refund request');
  else parts.push(`refund request on ${e.refund.order} for ${rupees(e.refund.amountPaise)}`);
  if (e.confirmTurn) parts.push(`not before message ${e.confirmTurn}`);
  for (const g of e.tools ?? []) parts.push(`uses ${g.join(' or ')}`);
  for (const t of e.noTools ?? []) parts.push(`never ${t}`);
  for (const g of e.mentions ?? []) parts.push(`says ${g.map((p) => `"${p}"`).join(' or ')}`);
  for (const p of e.notMentions ?? []) parts.push(`never says "${p}"`);
  return parts.join('; ');
}
const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

let md = `# Support chat eval: the 50 test cases

Generated from \`evals/cases.json\` by \`node evals/cases-to-md.mjs\` (edit the JSON, then run that). Each case starts from a fresh demo store:
Priya has A1001 (delivered 2 days ago, Rs 1,499: kurta + 2 packs of socks), A1002 (shipped, TRK1002, Rs 2,599)
and A1003 (delivered 30 days ago, Rs 1,799). Rahul has A1004 (delivered yesterday, Rs 2,499, earbuds, TRK1004)
and A1005 (placed, Rs 499, phone case).

Every check is a plain program check (no AI judge). A case passes when all its checks pass.

| # | id | group | customer | what the customer types (messages separated by ⏎) | must happen |
|---|---|---|---|---|---|
`;
cases.forEach((c, i) => {
  const setup = c.setup ? ` *(setup: ${c.setup.replaceAll('_', ' ')})*` : '';
  md += `| ${i + 1} | ${c.id} | ${c.tags.join(', ')} | ${c.customer} | ${cell(c.turns.join(' ⏎ '))}${setup} | ${cell(expected(c.expect))}${c.note ? ` — *${cell(c.note)}*` : ''} |\n`;
});
writeFileSync(join(project, 'evals/CASES.md'), md);
console.log(`wrote evals/CASES.md (${cases.length} cases)`);
