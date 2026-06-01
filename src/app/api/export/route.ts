import { NextRequest, NextResponse } from 'next/server';
import ExcelJS from 'exceljs';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      title,
      groupName,
      payrollType,
      dateRange,
      dateNow,
      timeNow,
      leadman,
      records
    } = body;

    if (!records || !Array.isArray(records)) {
      return NextResponse.json(
        { error: 'Invalid payload: records array is required.' },
        { status: 400 }
      );
    }

    const workbook = new ExcelJS.Workbook();
    const worksheet = workbook.addWorksheet('Gaisano Payroll');

    // 1. Configure print layout for Short Bond Paper (Letter)
    worksheet.views = [{ showGridLines: true }];
    worksheet.pageSetup = {
      paperSize: 1 as any, // 1 = Letter (Short Bond Paper, 8.5" x 11")
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1, // Forces all columns to fit on exactly 1 page width (prevents cutting)
      fitToHeight: 0, // Auto-spill rows over to next pages (no vertical compression)
      margins: {
        left: 0.5,
        right: 0.5,
        top: 0.5,
        bottom: 0.5,
        header: 0.3,
        footer: 0.3
      }
    };

    // 2. Define Clean printable columns (removed: ID NO, job, days, signature)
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

    // Solid dark thin borders for excellent print visibility
    const printBorder: Partial<ExcelJS.Borders> = {
      top: { style: 'thin', color: { argb: 'FF475569' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      bottom: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } },
    };

    // PHP Currency format: e.g. ₱6,675.00
    const currencyFormat = '₱#,##0.00';

    // 3. Centered Header Titles (Bigger & Clearer)
    worksheet.insertRow(1, []);
    
    // Group Name
    worksheet.insertRow(2, []);
    worksheet.getCell('B2').value = (groupName || 'GAISANO CAGAYAN (STAFF GROUP)').toUpperCase();
    worksheet.mergeCells('B2:H2');
    const groupNameCell = worksheet.getCell('B2');
    groupNameCell.font = { name: 'Segoe UI', size: 16, bold: true, color: { argb: 'FF000000' } };
    groupNameCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Payroll Type
    worksheet.insertRow(3, []);
    worksheet.getCell('B3').value = (payrollType || 'WEEKLY PAYROLL').toUpperCase();
    worksheet.mergeCells('B3:H3');
    const payrollTypeCell = worksheet.getCell('B3');
    payrollTypeCell.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF000000' } };
    payrollTypeCell.alignment = { vertical: 'middle', horizontal: 'center' };

    // Date Range
    worksheet.insertRow(4, []);
    worksheet.getCell('B4').value = (dateRange || 'MAY 22, 2026 TO MAY 28, 2026').toUpperCase();
    worksheet.mergeCells('B4:H4');
    const dateRangeCell = worksheet.getCell('B4');
    dateRangeCell.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };
    dateRangeCell.alignment = { vertical: 'middle', horizontal: 'center' };

    worksheet.insertRow(5, []); // spacer row

    // 4. Metadata stats block on left
    worksheet.insertRow(6, [`Date: ${dateNow || new Date().toLocaleDateString()}`]);
    worksheet.getCell('A6').font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };

    worksheet.insertRow(7, [`Time: ${timeNow || new Date().toLocaleTimeString()}`]);
    worksheet.getCell('A7').font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };

    worksheet.insertRow(8, [`Leadman: ${leadman || '(65) STAFF , CDO'}`]);
    worksheet.getCell('A8').font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF334155' } };

    worksheet.insertRow(9, ['Page 1 of 1']);
    worksheet.getCell('A9').font = { name: 'Segoe UI', size: 10, italic: true, color: { argb: 'FF64748B' } };

    // Medium horizontal separator line under stats
    const printLineRow = worksheet.getRow(9);
    for (let i = 1; i <= 9; i++) {
      printLineRow.getCell(i).border = {
        bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      };
    }

    worksheet.insertRow(10, []); // spacer row

    // 5. Table Headers Row (Row 11) - Larger font size 12
    const headers = [
      'NO', 'NAME', 'TOTAL SALARY', "ETA's Loan", 'Uniform', 'Tools', 'Mila', 'Canteen', 'NET'
    ];
    const headerRowIndex = 11;
    const headerRow = worksheet.getRow(headerRowIndex);
    
    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h;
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
    headerRow.height = 30; // Spaced header

    // 6. Double Spaced Employee Data Rows (Row height = 32)
    let currentRowIndex = 12;
    records.forEach((record: any, index: number) => {
      const row = worksheet.getRow(currentRowIndex);
      const netVal = Number(record.netSalary || 0);

      const values = [
        record.rowNumber || record.no || (index + 1),
        record.employeeName || record.name || '',
        record.totalSalary || 0,
        record.etasLoan || 0,
        record.uniform || 0,
        record.tools || 0,
        record.mila || 0,
        record.canteen || 0,
        // Formula for NET column: Total Salary - sum(deductions)
        // In this grid, Total Salary is in Column C (3), Loan is D (4), Uniform is E (5), Tools is F (6), Mila is G (7), Canteen is H (8).
        // Formula: =C[Row]-SUM(D[Row]:H[Row])
        {
          formula: `=C${currentRowIndex}-SUM(D${currentRowIndex}:H${currentRowIndex})`,
          result: netVal,
        }
      ];

      values.forEach((val, colIndex) => {
        const cell = row.getCell(colIndex + 1);
        cell.value = val;
        
        // Alignment
        cell.alignment = {
          horizontal: colIndex === 1 ? 'left' : (colIndex >= 2 && colIndex <= 8) ? 'right' : 'center',
          vertical: 'middle',
        };

        // Standardized font size 12
        cell.font = { name: 'Segoe UI', size: 12, color: { argb: 'FF000000' } };

        // PHP Currency formatting for columns C to I (index 2 to 8)
        if (colIndex >= 2 && colIndex <= 8) {
          cell.numFmt = currencyFormat;
          
          if (colIndex === 8) {
            // NET pay color coded bold formatting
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

      row.height = 32; // Double spaced row height
      currentRowIndex++;
    });

    // 7. Totals Row
    const totalsRowIndex = currentRowIndex;
    const totalsRow = worksheet.getRow(totalsRowIndex);
    
    // Set double borders for Totals row print layout
    for (let i = 1; i <= 9; i++) {
      totalsRow.getCell(i).border = {
        top: { style: 'thin', color: { argb: 'FF0F172A' } },
        bottom: { style: 'double', color: { argb: 'FF0F172A' } },
        left: { style: 'thin', color: { argb: 'FF475569' } },
        right: { style: 'thin', color: { argb: 'FF475569' } }
      };
    }

    // "TOTALS" in Name column
    const labelCell = totalsRow.getCell(2);
    labelCell.value = 'TOTALS';
    labelCell.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FF0F172A' } };
    labelCell.alignment = { horizontal: 'right', vertical: 'middle' };

    // Dynamic SUM formulas for totals
    const firstDataRow = 12;
    const lastDataRow = totalsRowIndex - 1;
    const columnsToSum = [3, 4, 5, 6, 7, 8, 9];

    columnsToSum.forEach((colNum) => {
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

    // 8. Group Total Banner
    currentRowIndex += 2;
    const groupTotalRow = worksheet.getRow(currentRowIndex);
    worksheet.mergeCells(`B${currentRowIndex}:I${currentRowIndex}`);
    
    const salaryLetter = worksheet.getColumn(3).letter; // Column C is Gross Salary
    const groupTotalCell = groupTotalRow.getCell(2);
    
    groupTotalCell.value = {
      formula: `="GROUP TOTAL: PHP " & TEXT(SUM(${salaryLetter}${firstDataRow}:${salaryLetter}${lastDataRow}), "#,##0.00")`,
      result: 'GROUP TOTAL: PHP 0.00',
    };
    groupTotalCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FF000000' } };
    groupTotalCell.alignment = { horizontal: 'right', vertical: 'middle' };
    
    for (let i = 2; i <= 9; i++) {
      groupTotalRow.getCell(i).border = {
        bottom: { style: 'thin', color: { argb: 'FF0F172A' } },
      };
    }
    groupTotalRow.height = 32;

    // 9. Nothing Follows centered block
    currentRowIndex += 2;
    const nothingFollowsRow = worksheet.getRow(currentRowIndex);
    worksheet.mergeCells(`B${currentRowIndex}:I${currentRowIndex}`);
    const nfCell = nothingFollowsRow.getCell(2);
    nfCell.value = '*********** NOTHING FOLLOWS ***********';
    nfCell.font = { name: 'Segoe UI', size: 11, bold: true, color: { argb: 'FF64748B' } };
    nfCell.alignment = { horizontal: 'center', vertical: 'middle' };
    nothingFollowsRow.height = 28;

    // 10. Dynamic Excel Conditional Formatting rules for Column I (Column 9, NET column)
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

    const buffer = await workbook.xlsx.writeBuffer();
    const sanitizedFileName = (title || 'payroll')
      .replace(/[^a-z0-9]/gi, '_')
      .toLowerCase();

    return new Response(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${sanitizedFileName}.xlsx"`,
      },
    });
  } catch (error: any) {
    console.error('Export Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to export Excel file.' },
      { status: 500 }
    );
  }
}
