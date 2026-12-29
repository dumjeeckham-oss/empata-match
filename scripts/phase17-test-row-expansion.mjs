/**
 * Usage: node test-row-expansion.mjs <sanitized-template.xlsx> <private-test-dir>
 * Uses only existing JSZip and Node 24 native TS support.
 * For production: run using the project's TS runner if its Node lacks TS stripping.
 * Test outputs are private and should never be generated from unsanitized data for delivery.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {expandAttendanceZip, setAttendanceCell} from '../src/lib/attendanceRowExpansion.ts';
const require = createRequire(import.meta.url);
const JSZip = require('jszip');
const [source, outDir] = process.argv.slice(2);
if (!source || !outDir) throw new Error('template path and private test output dir required');
const bytes = await fs.readFile(source);
await fs.mkdir(outDir, {recursive:true});
const sheetPath = 'xl/worksheets/sheet1.xml';
for (const count of [9,10,31]) {
  const zip = await JSZip.loadAsync(bytes);
  const layout = await expandAttendanceZip(zip, count);
  let sheet = await zip.file(sheetPath).async('string');
  const put = (address,value) => {sheet = setAttendanceCell(sheet,address,value);};
  for (let i=0; i<count; i++) {
    const r = layout.recordRow(i);
    // 7 non-overlapping, daytime, 1h records per synthetic workday.
    const day = Date.UTC(2026,11,7+Math.floor(i/7))/86400000 + 25569;
    const start = (9+(i%7))/24;
    for (const [col,value] of Object.entries({A:day,B:'합성 자립지원',C:'테스트',D:start,E:start+1/24,F:1/24,G:0,H:1/24,I:0,J:17000,K:null,L:null})) put(col+r,value);
  }
  const footer = {
    H21:count/24, I21:0, J21:count*17000, J22:count*17000,
    H27:count*17000,E28:count/24,E29:(40-count)/24,D31:17000,
    H7:count*17000,D6:count/24,H6:count*17000+'원',M9:40/24,
    H31:null,H32:null,H33:null,H34:null,H35:null,
  };
  for(const [original,value] of Object.entries(footer)) put(layout.moveCell(original),value);
  zip.file(sheetPath,sheet);
  assert.equal(layout.printLastRow, count===9 ? 35 : count===10 ? 36 : 57);
  assert.equal(layout.moveCell('H21'), count===9 ? 'H21' : count===10 ? 'H22' : 'H43');
  assert.equal(layout.moveCell('M9'),'M9');
  assert.equal(zip.file('xl/calcChain.xml'),null);
  const output = path.join(outDir,'test-'+count+'.xlsx');
  await fs.writeFile(output,await zip.generateAsync({type:'nodebuffer'}));
  console.log('WROTE',count,'rows; print bottom',layout.printLastRow,'; total',count*17000);
}

