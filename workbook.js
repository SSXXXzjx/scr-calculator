'use strict';

globalThis.SCR_WORKBOOK = (() => {
  const encoder = new TextEncoder();
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const packageNS = 'http://schemas.openxmlformats.org/package/2006';
  const relationNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const escape = (value) => String(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '\ufffd')
    .replace(/_x([0-9a-f]{4})_/gi, '_x005F_x$1_').replace(/[&<>"']/g, (character) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'}[character]));
  const crcTable = Uint32Array.from({length: 256}, (_, index) => {
    let crc = index;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
    return crc;
  });

  function zip(files) {
    const chunks = [];
    const central = [];
    let offset = 0;
    for (const [path, content] of Object.entries(files)) {
      const filename = encoder.encode(path);
      const bytes = encoder.encode(xml + content);
      let crc = 0xffffffff;
      for (const value of bytes) crc = crcTable[(crc ^ value) & 255] ^ (crc >>> 8);
      crc ^= 0xffffffff;
      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(12, 33, true);
      header.setUint32(14, crc, true);
      header.setUint32(18, bytes.length, true);
      header.setUint32(22, bytes.length, true);
      header.setUint16(26, filename.length, true);
      const directory = new DataView(new ArrayBuffer(46));
      directory.setUint32(0, 0x02014b50, true);
      directory.setUint16(4, 20, true);
      new Uint8Array(directory.buffer).set(new Uint8Array(header.buffer, 4, 26), 6);
      directory.setUint32(42, offset, true);
      chunks.push(header.buffer, filename, bytes);
      central.push(directory.buffer, filename);
      offset += header.byteLength + filename.length + bytes.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, central.length / 2, true);
    end.setUint16(10, central.length / 2, true);
    end.setUint32(12, central.reduce((sum, bytes) => sum + bytes.byteLength, 0), true);
    end.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, end.buffer], {type: mime});
  }

  function column(index) {
    let name = '';
    for (let number = index + 1; number; number = Math.floor((number - 1) / 26)) name = String.fromCharCode(65 + (number - 1) % 26) + name;
    return name;
  }

  function worksheet({rows, widths, styles = {}}) {
    const dimensions = `A1:${column(rows[0].length - 1)}${rows.length}`;
    const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join('');
    const values = rows.map((row, index) => {
      const cells = row.map((value, cell) => {
        if (value == null || value === '') return '';
        const address = column(cell) + (index + 1);
        const style = index === 0 ? 1 : styles[cell] ?? 0;
        if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${address}" s="${style}"><v>${value}</v></c>`;
        return `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
      }).join('');
      return `<row r="${index + 1}"${index === 0 ? ' ht="28" customHeight="1"' : ''}>${cells}</row>`;
    }).join('');
    return `<worksheet xmlns="${sheetNS}"><dimension ref="${dimensions}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${values}</sheetData><autoFilter ref="${dimensions}"/></worksheet>`;
  }

  const styles = `<styleSheet xmlns="${sheetNS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0000000000"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF173E54"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

  function create(sheets) {
    const filePaths = sheets.map((_, index) => `worksheets/sheet${index + 1}.xml`);
    const stylesId = sheets.length + 1;
    const types = [[shorthand('workbook.xml'), 'sheet.main'], [shorthand('styles.xml'), 'styles'], ...filePaths.map((path) => [shorthand(path), 'worksheet'])]
      .map(([path, type]) => `<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${type}+xml"/>`).join('');
    const relationships = filePaths.map((path, index) => `<Relationship Id="rId${index + 1}" Type="${relationNS}/worksheet" Target="${path}"/>`).join('');
    const files = {
      '[Content_Types].xml': `<Types xmlns="${packageNS}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${types}</Types>`,
      '_rels/.rels': `<Relationships xmlns="${packageNS}/relationships"><Relationship Id="rId1" Type="${relationNS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `<workbook xmlns="${sheetNS}" xmlns:r="${relationNS}"><bookViews><workbookView/></bookViews><sheets>${sheets.map(({name}, index) => `<sheet name="${escape(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `<Relationships xmlns="${packageNS}/relationships">${relationships}<Relationship Id="rId${stylesId}" Type="${relationNS}/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': styles,
    };
    sheets.forEach((sheet, index) => { files[shorthand(filePaths[index])] = worksheet(sheet); });
    return zip(files);
  }

  function shorthand(path) { return `xl/${path}`; }

  return {create};
})();
