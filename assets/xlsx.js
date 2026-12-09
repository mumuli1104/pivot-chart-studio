'use strict';
// A single-sheet Open XML workbook with typed cells, a frozen header and a filter.
function workbookBlob(rows, sheetName) {
  if (rows.length > 1048576 || rows.some(row => row.length > 16384))
    throw Error('结果超出 Excel 单表行列上限，请缩小筛选范围。');
  const ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  function escapeXml(value) {
    return String(value).replace(/_x[\da-f]{4}_/gi, s => '_x005F_' + s.slice(1))
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,
        c => '_x' + c.charCodeAt(0).toString(16).padStart(4,'0') + '_')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  }
  function col(index) {
    let n = index + 1, name = '';
    while (n) {n--; name = String.fromCharCode(65 + n % 26) + name; n = Math.floor(n / 26);}
    return name;
  }
  function cell(value, index, rowNumber) {
    if (value === null || value === undefined || value === '') return '';
    const addr = ' r="' + col(index) + rowNumber + '"';
    if (value instanceof Date) {
      const serial = value.getTime() / 86400000 + 25569;
      return '<c' + addr + ' s="' + (serial % 1 ? 3 : 2) + '"><v>' + (serial < 61 ? serial - 1 : serial) + '</v></c>';
    }
    if (typeof value === 'number' && Number.isFinite(value)) return '<c' + addr + '><v>' + value + '</v></c>';
    if (typeof value === 'boolean') return '<c' + addr + ' t="b"><v>' + Number(value) + '</v></c>';
    if (String(value).length > 32767) throw Error('有单元格超过 Excel 的 32767 字符限制。');
    return '<c' + addr + (rowNumber === 1 ? ' s="1"' : '') + ' t="inlineStr"><is><t xml:space="preserve">' + escapeXml(value) + '</t></is></c>';
  }
  const types = {'workbook':'sheet.main', 'worksheets/sheet1':'worksheet', 'styles':'styles'};
  const dir = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const files = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      Object.entries(types).map(([key,val]) => '<Override PartName="/xl/' + key + '.xml" ContentType="' + dir + val + '+xml"/>').join('') + '</Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<workbook xmlns="' + ns + '" xmlns:r="' + rel + '"><sheets><sheet name="' + escapeXml(sheetName) + '" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="' + rel + '/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<styleSheet xmlns="' + ns + '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4">' +
      [[0,0],[0,1],[14,0],[22,0]].map(([fmt,font]) => '<xf numFmtId="' + fmt + '" fontId="' + font + '" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>').join('') +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + ns + '"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultColWidth="18" defaultRowHeight="15"/><sheetData>' +
      rows.map((row, i) => '<row r="' + (i+1) + '">' + row.map((v, j) => cell(v, j, i+1)).join('') + '</row>').join('') +
      '</sheetData><autoFilter ref="A1:' + col(rows[0].length-1) + rows.length + '"/></worksheet>'
  };
  return zipWorkbook(files);
}
// ZIP stored entries allow a portable offline build without a compression dependency.
function zipWorkbook(files) {
  const encoder = new TextEncoder(), parts = [], directory = [];
  const crcTable = Array.from({length:256}, (_, n) => {
    for (let bit=0; bit<8; bit++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
    return n >>> 0;
  });
  function block(fields) {
    const out = new Uint8Array(fields.reduce((size, [width]) => size + width, 0));
    const view = new DataView(out.buffer);
    let pos = 0;
    for (const [width,value] of fields) {
      if (width === 2) view.setUint16(pos,value,true); else view.setUint32(pos,value,true);
      pos += width;
    }
    return out;
  }
  let offset = 0, directorySize = 0;
  for (const [path, xml] of Object.entries(files)) {
    const name = encoder.encode(path), data = encoder.encode(xml);
    let crc = 0xffffffff;
    for (const b of data) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
    const common = [[2,20],[2,0],[2,0],[2,0],[2,33],[4,~crc],[4,data.length],[4,data.length],[2,name.length],[2,0]];
    const local = block([[4,0x04034b50],...common]);
    const central = block([[4,0x02014b50],[2,20],...common,[2,0],[2,0],[2,0],[4,0],[4,offset]]);
    parts.push(local,name,data); directory.push(central,name);
    offset += local.length + name.length + data.length;
    directorySize += central.length + name.length;
  }
  const count = Object.keys(files).length;
  const end = block([[4,0x06054b50],[2,0],[2,0],[2,count],[2,count],[4,directorySize],[4,offset],[2,0]]);
  return new Blob([...parts,...directory,end], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function downloadWorkbook(rows, name) {
  try {save(workbookBlob(rows, name), name + '.xlsx');}
  catch (err) {byId('msg').textContent = '导出失败：' + err.message;}
}
