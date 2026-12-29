/**
 * Structural expansion ONLY for the sanitized, single-sheet 2611 template.
 * No source data, private identifiers, network access, or calculation logic.
 * Call immediately after loading a FRESH template with JSZip, before writing values.
 */
import type JSZip from 'jszip';

const ROW_START = 11;
const BASE_ROW_END = 19;
const INSERT_AT = 20;
const BASE_PRINT_END = 35;
const SHEET = 'xl/worksheets/sheet1.xml';
const BOOK = 'xl/workbook.xml';

export interface AttendanceLayout {
  addedRows: number;
  dataFirstRow: number;
  dataLastRow: number;
  printLastRow: number;
  recordRow(index: number): number;
  moveCell(original: string): string;
}

function required(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error('2611 template layout: ' + message);
}

function makeLayout(count: number): AttendanceLayout {
  required(Number.isSafeInteger(count) && count >= 0 && count <= 10000, 'invalid record count');
  const addedRows = Math.max(0, count - 9);
  return {
    addedRows, dataFirstRow: ROW_START, dataLastRow: BASE_ROW_END + addedRows,
    printLastRow: BASE_PRINT_END + addedRows,
    recordRow(index) {
      required(Number.isInteger(index) && index >= 0 && index < count, 'record index outside count');
      return ROW_START + index;
    },
    moveCell(original) {
      const match = /^(\$?[A-Z]{1,3}\$?)([1-9]\d*)$/.exec(original);
      required(match, 'invalid original cell: ' + original);
      const row = Number(match[2]);
      return match[1] + (row >= INSERT_AT ? row + addedRows : row);
    },
  };
}

function rowId(row: string): number {
  const m = /^<row\b[^>]*\br="(\d+)"/.exec(row);
  required(m, 'row missing address');
  return Number(m[1]);
}

function moveRow(row: string, newRow: number): string {
  const old = rowId(row);
  let result = row.replace(/^(<row\b[^>]*\br=")\d+/, (_m, prefix: string) => prefix + newRow);
  result = result.replace(/(<c\b[^>]*\br="[A-Z]{1,3})\d+(")/g, (_m, a: string, b: string) => a + newRow + b);
  required(rowId(result) === newRow, 'row address replacement failed: ' + old);
  return result;
}

function blankClone(row: string, newRow: number): string {
  // Clone style and row dimensions, never clone a value, formula, shared string,
  // inline string, or account/memo from a data row.
  const blank = row.replace(/<c\b([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (_m, attrs: string) =>
    '<c' + attrs.replace(/\s+t="[^"]*"/g, '') + '/>');
  return moveRow(blank, newRow);
}

function shiftReferenceList(ref: string, layout: AttendanceLayout): string {
  return ref.replace(/\$?[A-Z]{1,3}\$?[1-9]\d*/g, value => layout.moveCell(value));
}

export function expandAttendanceXml(sheetXml: string, workbookXml: string, count: number) {
  const layout = makeLayout(count);
  // Deliberately fail closed on a different layout or feature requiring reference
  // updates beyond this verified template. Do not silently export truncated files.
  required(!/<(?:tableParts|drawing|legacyDrawing|hyperlinks|conditionalFormatting|dataValidations|autoFilter|rowBreaks|colBreaks)\b/.test(sheetXml),
    'unexpected dependent worksheet feature; inspect before expanding');
  const sheetData = /<sheetData>([\s\S]*?)<\/sheetData>/.exec(sheetXml);
  required(sheetData, 'missing sheetData');
  const rows = [...sheetData[1].matchAll(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)].map(m => m[0]);
  required(rows.length > 0 && new Set(rows.map(rowId)).size === rows.length, 'duplicate or missing rows');
  for (const n of [11,12,13,14,15,16,17,18,19,20,21,22,27,28,29,31,35]) {
    required(rows.some(r => rowId(r) === n), 'missing required original row ' + n);
  }
  const printPattern = /(<definedName\b[^>]*\bname="_xlnm\.Print_Area"[^>]*>[^<]*?)\$A\$1:\$J\$35(<\/definedName>)/g;
  required([...workbookXml.matchAll(printPattern)].length === 1, 'expected exactly one A1:J35 print area (use fresh template)');
  const clone = rows.find(r => rowId(r) === BASE_ROW_END)!;
  const expanded: string[] = [];
  for (const row of rows) {
    const n = rowId(row);
    if (n === INSERT_AT) {
      for (let i = 0; i < layout.addedRows; i++) expanded.push(blankClone(clone, INSERT_AT + i));
    }
    expanded.push(n >= INSERT_AT && layout.addedRows ? moveRow(row, n + layout.addedRows) : row);
  }
  let sheet = sheetXml.replace(sheetData[0], '<sheetData>' + expanded.join('') + '</sheetData>');
  if (layout.addedRows) {
    sheet = sheet.replace(/(<(?:dimension|mergeCell)\b[^>]*\bref=")([^"]+)(")/g,
      (_m, a: string, ref: string, b: string) => a + shiftReferenceList(ref, layout) + b);
    // Original 2611 formulas contain simple same-sheet cell addresses. Protect
    // quoted formula strings. The old SUM(H11:H19), I21, J21 etc MUST still be
    // overwritten with authoritative Worker results by the calling generator.
    sheet = sheet.replace(/(<f(?:\s[^>]*)?>)([\s\S]*?)(<\/f>)/g,
      (_m, a: string, f: string, b: string) => a + f.split(/("(?:[^"]|"")*")/g).map((part, i) =>
        i % 2 ? part : part.replace(/(?<![A-Za-z0-9_.])\$?[A-Z]{1,3}\$?[1-9]\d*(?![A-Za-z0-9_.])/g, cell => layout.moveCell(cell))
      ).join('') + b);
  }
  const workbook = workbookXml.replace(printPattern, (_m, a: string, b: string) =>
    a + '$A$1:$J$' + layout.printLastRow + b);
  return { sheetXml: sheet, workbookXml: workbook, layout };
}

/** Write a scalar into an existing styled cell, without stale formula/cache. Text
 *  uses inlineStr (no formula injection and no sharedStrings mutation).
 *  Duration numbers must be Excel day units; currency numbers must be won.
 */
export function setAttendanceCell(xml: string, address: string, value: string | number | null): string {
  required(/^[A-Z]{1,3}[1-9]\d*$/.test(address), 'invalid write address');
  required(typeof value !== 'number' || Number.isFinite(value), 'nonfinite value');
  let hits = 0;
  const pattern = new RegExp('<c\\b([^>]*?\\br="' + address + '"[^>]*?)(?:\\/>|>[\\s\\S]*?<\\/c>)', 'g');
  const result = xml.replace(pattern, (_m, attrs: string) => {
    hits++;
    const a = attrs.replace(/\s+t="[^"]*"/g, '');
    if (value === null) return '<c' + a + '/>';
    if (typeof value === 'number') return '<c' + a + '><v>' + value + '</v></c>';
    const escaped = value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    return '<c' + a + ' t="inlineStr"><is><t xml:space="preserve">' + escaped + '</t></is></c>';
  });
  required(hits === 1, 'cell must exist exactly once: ' + address);
  return result;
}

/** Preserve each cell's other styling while switching duration cells to the
 * template's existing elapsed-time [h]:mm format. In particular E29 and I21
 * cannot use h:mm because their values may exceed 24 hours. */
export function applyElapsedDurationFormats(sheetXml: string, stylesXml: string, layout: AttendanceLayout) {
  const block = /<cellXfs\b([^>]*)>([\s\S]*?)<\/cellXfs>/.exec(stylesXml);
  required(block, 'cellXfs missing');
  const originals = [...block[2].matchAll(/<xf\b[^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map(m=>m[0]);
  required(originals.length > 0, 'no cell styles');
  const fmt = [...stylesXml.matchAll(/<numFmt\b[^>]*\/>/g)].map(m=>m[0])
    .find(tag => /\bformatCode="\[h\]:mm"/i.test(tag));
  const fmtId = fmt && /\bnumFmtId="(\d+)"/.exec(fmt)?.[1];
  required(fmtId, 'existing elapsed [h]:mm format missing');
  const xfs = [...originals], cache = new Map<number,number>();
  function getStyle(index: number): number {
    required(originals[index], 'unknown style index ' + index);
    if (cache.has(index)) return cache.get(index)!;
    let xf = originals[index];
    if (new RegExp('\\bnumFmtId="' + fmtId + '"').test(xf)) return index;
    required(/\bnumFmtId="\d+"/.test(xf), 'style missing number format');
    xf = xf.replace(/\bnumFmtId="\d+"/, 'numFmtId="'+fmtId+'"');
    if (/\bapplyNumberFormat="[^"]+"/.test(xf)) {
      xf = xf.replace(/\bapplyNumberFormat="[^"]+"/, 'applyNumberFormat="1"');
    } else {
      xf = xf.replace(/^<xf\b/, '<xf applyNumberFormat="1"');
    }
    const newIndex = xfs.length;
    xfs.push(xf); cache.set(index,newIndex); return newIndex;
  }
  const summary = new Set(['D6','H21','I21','E28','E29'].map(a=>layout.moveCell(a)));
  const sheet = sheetXml.replace(/<c\b[^>]*>/g, tag=>{
    const address = /\br="([A-Z]{1,3})(\d+)"/.exec(tag);
    if (!address) return tag;
    const r = Number(address[2]);
    if (!summary.has(address[1]+r) &&
        !(r>=layout.dataFirstRow && r<=layout.dataLastRow && ['F','H','I'].includes(address[1]))) return tag;
    const original = /\bs="(\d+)"/.exec(tag);
    required(original,'duration cell missing style');
    const index = getStyle(Number(original[1]));
    return tag.replace(/\bs="\d+"/,'s="'+index+'"');
  });
  const styles = stylesXml.replace(block[0], '<cellXfs' + block[1].replace(/\bcount="\d+"/,'count="'+xfs.length+'"') +
    '>' + xfs.join('') + '</cellXfs>');
  return {sheetXml:sheet,stylesXml:styles};
}

/** JSZip integration: expand before the existing value-writing loop. Removes the
 *  old calcChain and its package references; the chain cannot refer to old rows.
 */
export async function expandAttendanceZip(zip: JSZip, recordCount: number): Promise<AttendanceLayout> {
  const sheet = zip.file(SHEET), book = zip.file(BOOK);
  required(sheet && book, 'missing workbook XML');
  const expanded = expandAttendanceXml(await sheet.async('string'), await book.async('string'), recordCount);
  const stylePath = 'xl/styles.xml';
  const stylesFile = zip.file(stylePath);
  required(stylesFile,'missing style XML');
  const formatted = applyElapsedDurationFormats(expanded.sheetXml,await stylesFile.async('string'),expanded.layout);
  const relPath = 'xl/_rels/workbook.xml.rels';
  const typesPath = '[Content_Types].xml';
  const rel = zip.file(relPath), types = zip.file(typesPath);
  required(rel && types, 'missing package metadata');
  const relXml = (await rel.async('string')).replace(/<Relationship\b[^>]*\bType="[^"]*\/calcChain"[^>]*\/>/g, '');
  const typesXml = (await types.async('string')).replace(/<Override\b[^>]*\bPartName="\/xl\/calcChain\.xml"[^>]*\/>/g, '');
  required(!/\/calcChain"/.test(relXml) && !/\/xl\/calcChain\.xml"/.test(typesXml), 'could not remove old calc chain');
  zip.file(SHEET, formatted.sheetXml);
  zip.file(stylePath, formatted.stylesXml);
  zip.file(BOOK, expanded.workbookXml);
  zip.file(relPath, relXml);
  zip.file(typesPath, typesXml);
  zip.remove('xl/calcChain.xml');
  return expanded.layout;
}
