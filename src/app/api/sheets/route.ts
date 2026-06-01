import { NextRequest, NextResponse } from 'next/server';
import { db, payrollSheets, payrollRecords } from '@/db';
import { eq, sql } from 'drizzle-orm';

// GET: List all payroll sheets with their record counts
export async function GET() {
  try {
    const sheetsList = await db
      .select({
        id: payrollSheets.id,
        title: payrollSheets.title,
        scanDate: payrollSheets.scanDate,
        groupName: payrollSheets.groupName,
        payrollType: payrollSheets.payrollType,
        dateRange: payrollSheets.dateRange,
        dateNow: payrollSheets.dateNow,
        timeNow: payrollSheets.timeNow,
        leadman: payrollSheets.leadman,
        recordCount: sql<number>`CAST(count(${payrollRecords.id}) AS INTEGER)`,
      })
      .from(payrollSheets)
      .leftJoin(payrollRecords, eq(payrollSheets.id, payrollRecords.sheetId))
      .groupBy(payrollSheets.id)
      .orderBy(sql`${payrollSheets.scanDate} DESC`);

    return NextResponse.json({
      success: true,
      sheets: sheetsList,
    });
  } catch (error: any) {
    console.error('List Sheets Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to retrieve payroll sheets.' },
      { status: 500 }
    );
  }
}

// POST: Save a new scanned payroll sheet with all its employee records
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

    // Insert sheet and records inside an atomic transaction
    const newSheet = await db.transaction(async (tx) => {
      const [insertedSheet] = await tx
        .insert(payrollSheets)
        .values({
          title: title || `Scan - ${new Date().toLocaleString()}`,
          scanDate: new Date().toISOString(),
          groupName: groupName || '',
          payrollType: payrollType || '',
          dateRange: dateRange || '',
          dateNow: dateNow || '',
          timeNow: timeNow || '',
          leadman: leadman || '',
        })
        .returning();

      if (records.length > 0) {
        const recordsToInsert = records.map((r: any) => {
          // Calculate if math checks out
          const expectedNet = Number(
            (
              r.totalSalary -
              (r.etasLoan + r.uniform + r.tools + r.mila + r.canteen)
            ).toFixed(2)
          );
          const actualNet = Number(r.netSalary || r.net || 0);
          const mathIsValid = Math.abs(expectedNet - actualNet) < 0.01;

          return {
            sheetId: insertedSheet.id,
            rowNumber: Number(r.rowNumber || r.no || 0),
            idNo: String(r.idNo || r.id_no || ''),
            employeeName: String(r.employeeName || r.name || 'Unknown'),
            job: String(r.job || ''),
            days: Number(r.days ?? 0),
            totalSalary: Number(r.totalSalary || 0),
            etasLoan: Number(r.etasLoan || 0),
            uniform: Number(r.uniform || 0),
            tools: Number(r.tools || 0),
            mila: Number(r.mila || 0),
            canteen: Number(r.canteen || 0),
            netSalary: actualNet,
            isValid: mathIsValid ? 1 : 0,
          };
        });

        await tx.insert(payrollRecords).values(recordsToInsert);
      }

      return insertedSheet;
    });

    return NextResponse.json({
      success: true,
      sheet: newSheet,
    });
  } catch (error: any) {
    console.error('Save Sheet Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to save payroll sheet.' },
      { status: 500 }
    );
  }
}
