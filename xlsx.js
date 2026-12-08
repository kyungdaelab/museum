// 엑셀 파일(.xlsx) 만들기 · 읽기. 바깥 라이브러리 없이 브라우저 기능만 쓴다 (학교망에서 CDN 이 막혀도 동작).
//   makeXlsx(rows, widths) → Blob         : 표(줄들의 배열)를 엑셀 파일로
//   readTable(file)        → [[칸, …], …] : 엑셀(.xlsx) 또는 CSV 파일의 첫 시트를 표로
// .xlsx 는 XML 파일 몇 개를 zip 으로 묶은 것이라, zip 을 묶고 푸는 부분과 XML 을 쓰고 읽는 부분으로 되어 있다.

const enc = new TextEncoder();
const xml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const colName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
const colIndex = (ref) => [...ref.replace(/\d+/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

// ───────── zip
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (bytes) => { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// files: { '경로': '내용' } → zip 파일의 바이트. 내용은 글이거나 바이트(Uint8Array)
export async function zip(files) {
  const parts = [], central = []; let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = typeof text === 'string' ? enc.encode(text) : text,data = await pipe(raw, new CompressionStream('deflate-raw')), nm = enc.encode(name);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true); head.setUint16(8, 8, true);
    head.setUint32(14, crc32(raw), true); head.setUint32(18, data.length, true); head.setUint32(22, raw.length, true); head.setUint16(26, nm.length, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true); cen.setUint16(10, 8, true);
    cen.setUint32(16, crc32(raw), true); cen.setUint32(20, data.length, true); cen.setUint32(24, raw.length, true); cen.setUint16(28, nm.length, true); cen.setUint32(42, offset, true);
    parts.push(head.buffer, nm, data); central.push(cen.buffer, nm);
    offset += 30 + nm.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.byteLength, 0), end = new DataView(new ArrayBuffer(22)), count = central.length / 2;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
  return new Uint8Array(await new Blob([...parts, ...central, end.buffer]).arrayBuffer());
}

// zip 파일의 바이트 → { '경로': '내용' }
export async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), dec = new TextDecoder(), out = {};
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('엑셀 파일(.xlsx)이 아니거나 파일이 깨졌어요');
  let p = v.getUint32(end + 16, true);
  for (let i = 0, n = v.getUint16(end + 10, true); i < n; i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen)), local = v.getUint32(p + 42, true);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = bytes.subarray(start, start + size);
    out[name] = dec.decode(method === 8 ? await pipe(data, new DecompressionStream('deflate-raw')) : data);
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return out;
}

// ───────── 엑셀 파일 만들기: 첫 줄은 굵게, widths 는 칸 너비(글자 수)
export async function makeXlsx(rows, widths = []) {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const cell = (v, r, c) => `<c r="${colName(c)}${r + 1}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const sheet = `${head}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + (widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '')
    + `<sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const bytes = await zip({
    '[Content_Types].xml': `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${head}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
  });
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ───────── 읽기
function parseXlsx(files) {
  const doc = (text) => new DOMParser().parseFromString(text, 'application/xml');
  const texts = (el) => [...el.getElementsByTagName('t')].map((t) => t.textContent).join('');
  const shared = files['xl/sharedStrings.xml'] ? [...doc(files['xl/sharedStrings.xml']).getElementsByTagName('si')].map(texts) : [];
  const path = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.length - b.length || a.localeCompare(b))[0];
  if (!path) throw new Error('엑셀 파일에서 시트를 찾지 못했어요');
  return [...doc(files[path]).getElementsByTagName('row')].map((row) => {
    const cells = [];
    for (const c of row.getElementsByTagName('c')) {
      const type = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      cells[colIndex(c.getAttribute('r') ?? colName(cells.length) + '1')] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? texts(c) : v;
    }
    return Array.from(cells, (x) => String(x ?? '').trim());
  });
}
// CSV: 따옴표 안의 쉼표 · 줄바꿈을 지킨다. 엑셀이 저장한 CSV 는 한글 인코딩이 두 가지라 둘 다 읽는다
function parseCsv(bytes) {
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder('euc-kr').decode(bytes); }
  const rows = [[]]; let cur = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') quoted = false; else cur += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t') { rows.at(-1).push(cur.trim()); cur = ''; }
    else if (ch === '\n') { rows.at(-1).push(cur.trim()); cur = ''; rows.push([]); }
    else if (ch !== '\r') cur += ch;
  }
  rows.at(-1).push(cur.trim());
  return rows;
}
export async function readTable(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new Error('옛 엑셀 형식(.xls)은 읽을 수 없어요. 엑셀에서 "다른 이름으로 저장 → Excel 통합 문서(.xlsx)"로 저장해 주세요');
  const rows = bytes[0] === 0x50 && bytes[1] === 0x4b ? parseXlsx(await unzip(bytes)) : parseCsv(bytes);   // zip 은 'PK' 로 시작한다
  return rows.filter((r) => r.some((x) => x));
}
