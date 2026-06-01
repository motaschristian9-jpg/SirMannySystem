import { NextRequest, NextResponse } from 'next/server';
import { db, payrollSheets, payrollRecords } from '@/db';
import { eq } from 'drizzle-orm';

// GET: Retrieve a specific payroll sheet metadata and all its records
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    // Gracefully handle both Next.js 14 sync and Next.js 15 async params
    const resolvedParams = 'then' in params ? await params : params;
    const sheetId = parseInt(resolvedParams.id, 10);

    if (isNaN(sheetId)) {
      return NextResponse.json(
        { error: 'Invalid sheet ID.' },
        { status: 400 }
      );
    }

    const sheet = await db
      .select()
      .from(payrollSheets)
      .where(eq(payrollSheets.id, sheetId))
      .get(); // returns a single item in better-sqlite3 Drizzle driver

    if (!sheet) {
      return NextResponse.json(
        { error: 'Payroll sheet not found.' },
        { status: 404 }
      );
    }

    const recordsList = await db
      .select()
      .from(payrollRecords)
      .where(eq(payrollRecords.sheetId, sheetId))
      .orderBy(payrollRecords.rowNumber);

    return NextResponse.json({
      success: true,
      sheet,
      records: recordsList,
    });
  } catch (error: any) {
    console.error('Fetch Sheet Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to retrieve payroll sheet records.' },
      { status: 500 }
    );
  }
}

// DELETE: Delete a specific payroll sheet (records will cascade delete automatically)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = 'then' in params ? await params : params;
    const sheetId = parseInt(resolvedParams.id, 10);

    if (isNaN(sheetId)) {
      return NextResponse.json(
        { error: 'Invalid sheet ID.' },
        { status: 400 }
      );
    }

    const deleted = await db
      .delete(payrollSheets)
      .where(eq(payrollSheets.id, sheetId))
      .returning();

    if (deleted.length === 0) {
      return NextResponse.json(
        { error: 'Payroll sheet not found or already deleted.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Payroll sheet deleted successfully.',
    });
  } catch (error: any) {
    console.error('Delete Sheet Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete payroll sheet.' },
      { status: 500 }
    );
  }
}
