import fs from "node:fs/promises";
import JSZip from "jszip";

const [template, output] = process.argv.slice(2);
const sample = { name: "합성 활동지원사", yearMonth: "2027-01", billingRateWon: 17000, records: [{ date: "2027-01-05", start: "09:00", end: "23:00", actualMinutes: 840, premiumActualMinutes: 240 }] };
const zip = await JSZip.loadAsync(await fs.readFile(template));
let xml = await zip.file("xl/worksheets/sheet1.xml").async("string");
const esc = value => String(value).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const excelDate = value => { const d = new Date(`${value}T00:00:00Z`); return Math.floor((d - new Date("1899-12-30T00:00:00Z")) / 86400000); };
const excelTime = value => { const [h,m] = value.split(":").map(Number); return (h * 60 + m) / 1440; };
const setCell = (cell, value, type = null) => { const re = new RegExp(`<c r="${cell}"([^>]*)>[\\s\\S]*?</c>|<c r="${cell}"([^>]*)/>`); const attrs = type ? ` t="${type}"` : ""; const content = type === "str" ? `<is><t>${esc(value)}</t></is>` : `<v>${value ?? ""}</v>`; const replacement = `<c r="${cell}"${attrs}>${content}</c>`; if (re.test(xml)) xml = xml.replace(re, replacement); else xml = xml.replace("</sheetData>", `<row r="999"><c r="${cell}"${attrs}>${content}</c></row></sheetData>`); };
const actual = sample.records.reduce((n,r)=>n+r.actualMinutes,0); const premiumActual = sample.records.reduce((n,r)=>n+r.premiumActualMinutes,0); const extra = premiumActual * .5; const weighted = actual + extra; const claim = Math.round(weighted * sample.billingRateWon / 60); const remaining = Math.max(0, 40 * 60 - weighted);
setCell("A2", `${sample.yearMonth.slice(0,4)}년 ${Number(sample.yearMonth.slice(5))}월분 장애인활동지원 사업비 청구`, "str"); setCell("C6", `${sample.name} (활동지원사)`, "str"); setCell("D6", weighted / 1440); setCell("H7", claim); setCell("M9", 40 / 24); setCell("D31", sample.billingRateWon); setCell("H21", actual / 1440); setCell("I21", extra / 1440); setCell("J21", claim); setCell("J22", claim); setCell("H27", claim); setCell("E28", weighted / 1440); setCell("E29", remaining / 1440);
sample.records.slice(0,9).forEach((r,i)=>{ const row=11+i; const rowExtra = r.premiumActualMinutes * .5; const rowWeighted = r.actualMinutes + rowExtra; setCell(`A${row}`, excelDate(r.date)); setCell(`B${row}`, "장애인 지역사회 자립지원 사업", "str"); setCell(`C${row}`, sample.name, "str"); setCell(`D${row}`, excelTime(r.start)); setCell(`E${row}`, excelTime(r.end)); setCell(`F${row}`, r.actualMinutes / 1440); setCell(`G${row}`, 0); setCell(`H${row}`, r.actualMinutes / 1440); setCell(`I${row}`, rowExtra / 1440); setCell(`J${row}`, Math.round(rowWeighted * sample.billingRateWon / 60)); });
zip.file("xl/worksheets/sheet1.xml", xml); await fs.writeFile(output, await zip.generateAsync({type:"nodebuffer", compression:"DEFLATE"})); console.log(`created ${output}`);
