import { readFileSync } from 'node:fs';

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const skipped = report.numPendingTests + report.numTodoTests;
if (!report.success || !report.numPassedTests || skipped > 0 || report.numPassedTests !== report.numTotalTests) {
  console.error(`Testes incompletos: ${report.numPassedTests}/${report.numTotalTests} aprovados, ${skipped} pulados.`);
  process.exit(1);
}
console.log(`${report.numPassedTests} testes aprovados, nenhum pulado.`);
