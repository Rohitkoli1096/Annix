export type ExcelColumnFormat = 'text' | 'currency' | 'number' | 'date' | 'status';

export interface ExcelColumnDef {
  header: string;
  key: string;
  width?: number;
  format?: ExcelColumnFormat;
  sumTotal?: boolean;
}

export interface ExcelSheetDef {
  name: string;
  title: string;
  subtitle?: string;
  columns: ExcelColumnDef[];
  rows: Array<Record<string, string | number | boolean | null | undefined>>;
}

function getColumnLetter(colNumber: number): string {
  let n = colNumber;
  let letter = '';
  while (n > 0) {
    const mod = (n - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    n = Math.floor((n - mod) / 26);
  }
  return letter;
}

export async function exportProfessionalExcel(params: {
  filename: string;
  messName: string;
  sheets: ExcelSheetDef[];
}): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = params.messName || 'Annix';
  workbook.created = new Date();

  const istStamp = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  for (const sheetDef of params.sheets) {
    const safeName = sheetDef.name.replace(/[*?:\\/[\]]/g, '').slice(0, 31) || 'Report';
    const ws = workbook.addWorksheet(safeName, {
      views: [{ state: 'frozen', ySplit: 4 }],
    });

    const colCount = Math.max(1, sheetDef.columns.length);
    const lastColLetter = getColumnLetter(colCount);

    // Row 1: Brand Title Banner
    ws.mergeCells(`A1:${lastColLetter}1`);
    const titleCell = ws.getCell('A1');
    titleCell.value = `${params.messName || 'Annix'} — ${sheetDef.title}`;
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B5E3A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 28;

    // Row 2: Subtitle & Export Timestamp
    ws.mergeCells(`A2:${lastColLetter}2`);
    const subCell = ws.getCell('A2');
    subCell.value = `${sheetDef.subtitle ? `${sheetDef.subtitle}  |  ` : ''}Generated: ${istStamp} IST  |  Records: ${sheetDef.rows.length}`;
    subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF1B5E3A' } };
    subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF7F6F1' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(2).height = 20;

    // Row 3: Accent Divider Spacer
    ws.getRow(3).height = 6;

    // Row 4: Styled Column Headers
    const headerRow = ws.getRow(4);
    headerRow.height = 24;
    sheetDef.columns.forEach((col, idx) => {
      const cell = headerRow.getCell(idx + 1);
      cell.value = col.header;
      cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14472B' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.format === 'currency' || col.format === 'number' ? 'right' : 'left',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FF0F3D24' } },
        bottom: { style: 'medium', color: { argb: 'FFF96E2A' } },
        left: { style: 'thin', color: { argb: 'FF2E7D4F' } },
        right: { style: 'thin', color: { argb: 'FF2E7D4F' } },
      };
    });

    ws.autoFilter = {
      from: { row: 4, column: 1 },
      to: { row: 4, column: colCount },
    };

    // Data Rows (starting at row 5)
    const startDataRow = 5;
    sheetDef.rows.forEach((rowObj, rIdx) => {
      const rowNum = startDataRow + rIdx;
      const excelRow = ws.getRow(rowNum);
      excelRow.height = 20;
      const isAlt = rIdx % 2 === 1;

      sheetDef.columns.forEach((col, cIdx) => {
        const cell = excelRow.getCell(cIdx + 1);
        const raw = rowObj[col.key];
        const sanitized =
          typeof raw === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
        cell.value = sanitized === undefined || sanitized === null ? '' : sanitized;
        cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } };

        let bgArgb = isAlt ? 'FFF8FAFC' : 'FFFFFFFF';
        let fgArgb = 'FF0F172A';
        let boldCell = false;

        if (col.format === 'currency') {
          cell.numFmt = '"₹"#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (col.format === 'number') {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (col.format === 'status') {
          const valUpper = String(raw || '').toUpperCase();
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          boldCell = true;
          if (['PAID', 'VERIFIED', 'PRESENT', 'ACTIVE', 'APPROVED', 'OK'].includes(valUpper)) {
            bgArgb = 'FFDCFCE7';
            fgArgb = 'FF166534';
          } else if (['UNPAID', 'REJECTED', 'ABSENT', 'ARCHIVED', 'RESIGNED', 'LOW STOCK'].includes(valUpper)) {
            bgArgb = 'FFFEE2E2';
            fgArgb = 'FF991B1B';
          } else if (['PENDING', 'PARTIAL', 'PENDING_VERIFICATION', 'ON_LEAVE'].includes(valUpper)) {
            bgArgb = 'FFFEF3C7';
            fgArgb = 'FF92400E';
          }
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        }

        cell.font = { name: 'Calibri', size: 10.5, bold: boldCell, color: { argb: fgArgb } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    });

    // Totals Summary Footer Row
    const hasTotals = sheetDef.columns.some((c) => c.sumTotal);
    if (hasTotals && sheetDef.rows.length > 0) {
      const endDataRow = startDataRow + sheetDef.rows.length - 1;
      const totalRowNum = endDataRow + 1;
      const totalRow = ws.getRow(totalRowNum);
      totalRow.height = 24;

      sheetDef.columns.forEach((col, cIdx) => {
        const cell = totalRow.getCell(cIdx + 1);
        const colLetter = getColumnLetter(cIdx + 1);
        if (cIdx === 0) {
          cell.value = 'TOTAL';
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
        } else if (col.sumTotal) {
          cell.value = { formula: `SUM(${colLetter}${startDataRow}:${colLetter}${endDataRow})` };
          cell.numFmt = col.format === 'currency' ? '"₹"#,##0' : '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else {
          cell.value = '';
        }
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1B5E3A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8F5E9' } };
        cell.border = {
          top: { style: 'medium', color: { argb: 'FF1B5E3A' } },
          bottom: { style: 'double', color: { argb: 'FF1B5E3A' } },
          left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
      });
    }

    // Auto-calculate generous column widths to avoid ### truncation
    sheetDef.columns.forEach((col, cIdx) => {
      let maxLen = col.header.length;
      sheetDef.rows.forEach((r) => {
        const val = r[col.key];
        const str = val === null || val === undefined ? '' : String(val);
        const displayLen = col.format === 'currency' ? str.length + 4 : str.length;
        if (displayLen > maxLen) maxLen = displayLen;
      });
      const width = col.width || Math.min(42, Math.max(13, maxLen + 4));
      ws.getColumn(cIdx + 1).width = width;
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const outName = params.filename.endsWith('.xlsx') ? params.filename : `${params.filename}.xlsx`;
  link.setAttribute('download', outName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
