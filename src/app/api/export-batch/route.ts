import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';
import { db, payrollSheets, payrollRecords } from '@/db';
import { eq, inArray } from 'drizzle-orm';

function sanitizeTabName(name: string, index: number): string {
  // Excel sheet names cannot exceed 31 characters and cannot contain: \ / ? * : [ ]
  let cleaned = name.replace(/[\\\/?:*\[\]]/g, '').trim();
  
  // Strip redundant prefix to make it fit in 31 chars nicely
  if (cleaned.toUpperCase().startsWith('GAISANO CAGAYAN')) {
    cleaned = cleaned.substring(15).trim();
  }
  
  // Clean parenthesis or brackets if left empty
  cleaned = cleaned.replace(/^\((.+)\)$/, '$1').trim();
  
  // Trim to 30 characters
  cleaned = cleaned.substring(0, 30).trim();
  return cleaned || `Group ${index + 1}`;
}

export async function POST(request: NextRequest) {
  try {
    const { sheetIds } = await request.json();

    if (!sheetIds || !Array.isArray(sheetIds) || sheetIds.length === 0) {
      return NextResponse.json(
        { error: 'Invalid payload: sheetIds non-empty array is required.' },
        { status: 400 }
      );
    }

    // 1. Fetch sheets from SQLite
    const sheetsList = await db
      .select()
      .from(payrollSheets)
      .where(inArray(payrollSheets.id, sheetIds));

    if (sheetsList.length === 0) {
      return NextResponse.json(
        { error: 'No matching payroll sheets found.' },
        { status: 404 }
      );
    }

    const workbook = new ExcelJS.Workbook();

    // Solid dark thin borders for printable sheet
    const printBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FF475569' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      bottom: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } },
    };

    const currencyFormat = '₱#,##0.00';

    // 2. Loop through each sheet to create individual tabs
    for (let sIdx = 0; sIdx < sheetsList.length; sIdx++) {
      const sheet = sheetsList[sIdx];
      
      // Fetch associated employee records
      const records = await db
        .select()
        .from(payrollRecords)
        .where(eq(payrollRecords.sheetId, sheet.id))
        .orderBy(payrollRecords.rowNumber);

      const tabTitle = sanitizeTabName(sheet.groupName || sheet.title, sIdx);
      const worksheet = workbook.addWorksheet(tabTitle);

      // Print-ready page layout setup for Letter
      worksheet.views = [{ showGridLines: true }];
      worksheet.pageSetup = {
        paperSize: 1 as any, // 1 = Letter (Short Bond Paper)
        orientation: 'portrait',
        fitToPage: true,
        fitToWidth: 1, // All columns fit on 1 page width
        fitToHeight: 0, // Auto-spill overflow rows
        margins: {
          left: 0.5,
          right: 0.5,
          top: 0.5,
          bottom: 0.5,
          header: 0.3,
          footer: 0.3
        }
      };

      // Set columns (ID NO, job, days, signature removed)
      worksheet.columns = [
        { header: 'NO', key: 'no', width: 6 },
        { header: 'NAME', key: 'name', width: 34 },
        { header: 'TOTAL SALARY', key: 'totalSalary', width: 18 },
        { header: 'ETA\'s Loan', key: 'etasLoan', width: 15 },
        { header: 'Uniform', key: 'uniform', width: 14 },
        { header: 'Tools', key: 'tools', width: 14 },
        { header: 'Mila', key: 'mila', width: 14 },
        { header: 'Canteen', key: 'canteen', width: 14 },
        { header: 'NET', key: 'net', width: 20 },
      ];

      // Centered block headers
      worksheet.insertRow(1, []);
      
      worksheet.insertRow(2, []);
      worksheet.getCell('B2').value = (sheet.groupName || 'GAISANO CAGAYAN (STAFF GROUP)').toUpperCase();
      worksheet.mergeCells('B2:H2');
      const gNameCell = worksheet.getCell('B2');
      gNameCell.font = { name: 'Segoe UI', size: 16, bold: true, color: { argb: 'FF000000' } };
      gNameCell.alignment = { vertical: 'middle', horizontal: 'center' };

      worksheet.insertRow(3, []);
      worksheet.getCell('B3').value = (sheet.payrollType || 'WEEKLY PAYROLL').toUpperCase();
      worksheet.mergeCells('B3:H3');
      const pTypeCell = worksheet.getCell('B3');
      pTypeCell.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF000000' } };
      pTypeCell.alignment = { vertical: 'middle', horizontal: 'center' };

      worksheet.insertRow(4, []);
      worksheet.getCell('B4').value = (sheet.dateRange || 'MAY 22, 2026 TO MAY 28, 2026').toUpperCase();
      worksheet.mergeCells('B4:H4');
      const dRangeCell = worksheet.getCell('B4');
      dRangeCell.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };
      dRangeCell.alignment = { vertical: 'middle', horizontal: 'center' };

      worksheet.insertRow(5, []); // spacer

      // Left metadata block
      worksheet.insertRow(6, [`Date: ${sheet.dateNow || ''}`]);
      worksheet.getCell('A6').font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };

      worksheet.insertRow(7, [`Time: ${sheet.timeNow || ''}`]);
      worksheet.getCell('A7').font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };

      worksheet.insertRow(8, [`Leadman: ${sheet.leadman || ''}`]);
      worksheet.getCell('A8').font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };

      worksheet.insertRow(9, ['Page 1 of 1']);
      worksheet.getCell('A9').font = { name: 'Segoe UI', size: 10, italic: true, color: { argb: 'FF64748B' } };

      // Separator line under stats
      const lineRow = worksheet.getRow(9);
      for (let i = 1; i <= 9; i++) {
        lineRow.getCell(i).border = {
          bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
        };
      }

      worksheet.insertRow(10, []); // spacer

      // Add Headers Row
      const tableHeaders = ['NO', 'NAME', 'TOTAL SALARY', "ETA's Loan", 'Uniform', 'Tools', 'Mila', 'Canteen', 'NET'];
      const hRow = worksheet.getRow(11);
      tableHeaders.forEach((thLabel, i) => {
        const cell = hRow.getCell(i + 1);
        cell.value = thLabel;
        cell.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          horizontal: i === 1 ? 'left' : (i >= 2 && i <= 8) ? 'right' : 'center',
          vertical: 'middle',
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF0F172A' } },
          bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
          left: { style: 'thin', color: { argb: 'FF475569' } },
          right: { style: 'thin', color: { argb: 'FF475569' } }
        };
      });
      hRow.height = 30;

      // Populate Employee Data rows (Row height = 32, Font = 12)
      let currentRowIndex = 12;
      records.forEach((record: any, index: number) => {
        const row = worksheet.getRow(currentRowIndex);
        const netVal = Number(record.netSalary || 0);

        const rowValues = [
          record.rowNumber || record.no || (index + 1),
          record.employeeName || record.name || '',
          record.totalSalary || 0,
          record.etasLoan || 0,
          record.uniform || 0,
          record.tools || 0,
          record.mila || 0,
          record.canteen || 0,
          // Dynamic live subtraction formula: Salary - sum(deductions)
          {
            formula: `=C${currentRowIndex}-SUM(D${currentRowIndex}:H${currentRowIndex})`,
            result: netVal,
          }
        ];

        rowValues.forEach((val, colIndex) => {
          const cell = row.getCell(colIndex + 1);
          cell.value = val;
          
          cell.alignment = {
            horizontal: colIndex === 1 ? 'left' : (colIndex >= 2 && colIndex <= 8) ? 'right' : 'center',
            vertical: 'middle',
          };

          cell.font = { name: 'Segoe UI', size: 12, color: { argb: 'FF000000' } };

          if (colIndex >= 2 && colIndex <= 8) {
            cell.numFmt = currencyFormat;
            if (colIndex === 8) {
              cell.font = {
                name: 'Segoe UI',
                size: 12,
                bold: true,
                color: { argb: netVal > 0 ? 'FF047857' : netVal < 0 ? 'FFB91C1C' : 'FF000000' }
              };
            }
          }

          cell.border = printBorder;
        });

        row.height = 32;
        currentRowIndex++;
      });

      // Table Totals
      const totalsRowIndex = currentRowIndex;
      const totalsRow = worksheet.getRow(totalsRowIndex);
      
      for (let i = 1; i <= 9; i++) {
        totalsRow.getCell(i).border = {
          top: { style: 'thin', color: { argb: 'FF0F172A' } },
          bottom: { style: 'double', color: { argb: 'FF0F172A' } },
          left: { style: 'thin', color: { argb: 'FF475569' } },
          right: { style: 'thin', color: { argb: 'FF475569' } }
        };
      }

      const totalLabel = totalsRow.getCell(2);
      totalLabel.value = 'TOTALS';
      totalLabel.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF0F172A' } };
      totalLabel.alignment = { horizontal: 'right', vertical: 'middle' };

      const firstDataRow = 12;
      const lastDataRow = totalsRowIndex - 1;
      const colsToSum = [3, 4, 5, 6, 7, 8, 9];

      colsToSum.forEach((colNum) => {
        const colLetter = worksheet.getColumn(colNum).letter;
        const cell = totalsRow.getCell(colNum);
        
        cell.value = {
          formula: `=SUM(${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`,
          result: 0,
        };
        
        cell.numFmt = currencyFormat;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };

        if (colNum === 9) {
          cell.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF047857' } };
        } else {
          cell.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF0F172A' } };
        }
      });
      totalsRow.height = 32;

      // Group Total merged block
      currentRowIndex += 2;
      const groupRow = worksheet.getRow(currentRowIndex);
      worksheet.mergeCells(`B${currentRowIndex}:I${currentRowIndex}`);
      
      const salLetter = worksheet.getColumn(3).letter;
      const gTotalCell = groupRow.getCell(2);
      gTotalCell.value = {
        formula: `="GROUP TOTAL: PHP " & TEXT(SUM(${salLetter}${firstDataRow}:${salLetter}${lastDataRow}), "#,##0.00")`,
        result: 'GROUP TOTAL: PHP 0.00',
      };
      gTotalCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FF000000' } };
      gTotalCell.alignment = { horizontal: 'right', vertical: 'middle' };

      for (let i = 2; i <= 9; i++) {
        groupRow.getCell(i).border = {
          bottom: { style: 'thin', color: { argb: 'FF0F172A' } },
        };
      }
      groupRow.height = 32;

      // Nothing Follows centered block
      currentRowIndex += 2;
      const nfRow = worksheet.getRow(currentRowIndex);
      worksheet.mergeCells(`B${currentRowIndex}:I${currentRowIndex}`);
      const nfCellCell = nfRow.getCell(2);
      nfCellCell.value = '*********** NOTHING FOLLOWS ***********';
      nfCellCell.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF64748B' } };
      nfCellCell.alignment = { horizontal: 'center', vertical: 'middle' };
      nfRow.height = 28;

      // Conditional formatting rules for NET column L (Column 9)
      worksheet.addConditionalFormatting({
        ref: `I${firstDataRow}:I${lastDataRow}`,
        rules: [
          {
            priority: 1,
            type: 'cellIs',
            operator: 'lessThan',
            formulae: ['0'],
            style: { font: { color: { argb: 'FFB91C1C' }, bold: true } }
          },
          {
            priority: 2,
            type: 'cellIs',
            operator: 'greaterThan',
            formulae: ['0'],
            style: { font: { color: { argb: 'FF047857' }, bold: true } }
          }
        ]
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();

    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="gaisano_consolidated_batch_payroll.xlsx"`,
      },
    });
  } catch (error: any) {
    console.error('Batch Export Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to export consolidated batch Excel file.' },
      { status: 500 }
    );
  }
}
