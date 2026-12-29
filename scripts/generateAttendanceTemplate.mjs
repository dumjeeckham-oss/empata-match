import fs from "node:fs/promises";
import JSZip from "jszip";

const source = process.argv[2];
const output = process.argv[3];
if (!source || !output) throw new Error("사용법: node scripts/generateAttendanceTemplate.mjs 원본.xlsx 출력.xlsx");
const zip = await JSZip.loadAsync(await fs.readFile(source));
const shared = zip.file("xl/sharedStrings.xml");
if (!shared) throw new Error("sharedStrings.xml이 없습니다.");
let sharedXml = await shared.async("string");
for (const value of ["김세민", "김영광 (이용자)", "김영광 동백 활동지원센터 자립지원", "하나은행", "입금 계좌 :", "444-910029-00704"]) sharedXml = sharedXml.split(value).join(value.includes("계좌") || value.includes("은행") || /\d/.test(value) ? "출력용 정보 제외" : "활동지원사");
zip.file("xl/sharedStrings.xml", sharedXml);
for (const name of ["xl/workbook.xml", "xl/worksheets/sheet1.xml"]) { const file = zip.file(name); if (!file) continue; let xml = await file.async("string"); xml = xml.split("김세민").join("활동지원사").split("김영광").join("이용자"); zip.file(name, xml); }
for (const name of ["docProps/core.xml", "docProps/custom.xml", "docProps/app.xml"]) zip.remove(name);
await fs.writeFile(output, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
console.log(`생성 완료: ${output}`);
