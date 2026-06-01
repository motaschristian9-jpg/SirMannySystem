import { NextRequest, NextResponse } from 'next/server';
import { createWorker } from 'tesseract.js';

export async function POST(request: NextRequest) {
  let worker: any = null;
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { error: 'No file uploaded.' },
        { status: 400 }
      );
    }

    // Convert file to buffer
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Initialize Tesseract locally
    worker = await createWorker('eng');
    const { data: { text } } = await worker.recognize(buffer);
    await worker.terminate();
    worker = null;

    if (!text) {
      throw new Error('Local OCR engine returned no readable text.');
    }

    const lines = text.split('\n');
    
    // We want to extract one or more group sections
    interface GroupSection {
      groupName: string;
      payrollType: string;
      dateRange: string;
      dateNow: string;
      timeNow: string;
      leadman: string;
      records: any[];
    }

    const groups: GroupSection[] = [];
    
    // Initialize a current group block.
    // If the page starts with rows, it will belong to a groupName = "" (spillover).
    let currentGroup: GroupSection = {
      groupName: '', // empty means spillover
      payrollType: 'WEEKLY PAYROLL',
      dateRange: 'MAY 22, 2026 TO MAY 28, 2026',
      dateNow: '',
      timeNow: '',
      leadman: '',
      records: []
    };

    // Matcher Regex tailored specifically to Gaisano print layout:
    // NO | ID NO (4 digits) | NAME (lazy match) | JOB (3 uppercase letters) | DAYS (integer) | SALARY (number)
    const rowRegex = /^\s*(\d+)\s+(\d{4})\s+([A-Za-z\s\,\.\-]+?)\s+([A-Z]{3})\s+(\d+)\s+([\d\s\.\,\-]+)\s*$/;

    lines.forEach((line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const lower = trimmed.toLowerCase();
      
      // Check if we hit a new Gaisano Group header block
      if (lower.includes('gaisano') || lower.includes('cagayan')) {
        // If the current group has records already, save it as a completed group and start a new one
        if (currentGroup.records.length > 0) {
          groups.push(currentGroup);
          currentGroup = {
            groupName: trimmed,
            payrollType: 'WEEKLY PAYROLL',
            dateRange: 'MAY 22, 2026 TO MAY 28, 2026',
            dateNow: '',
            timeNow: '',
            leadman: '',
            records: []
          };
        } else {
          // Update name of current empty group (if no records were matched yet)
          currentGroup.groupName = trimmed;
        }
        return;
      }

      // Check other header fields to update active group's metadata
      if (lower.includes('weekly') && lower.includes('payroll')) {
        currentGroup.payrollType = trimmed;
        return;
      }
      if (lower.includes('to') && (lower.includes('may') || lower.includes('june') || lower.includes('2026'))) {
        currentGroup.dateRange = trimmed;
        return;
      }
      if (lower.includes('date:')) {
        const match = trimmed.match(/date:\s*(\S+)/i);
        if (match) currentGroup.dateNow = match[1];
        return;
      }
      if (lower.includes('time:')) {
        const match = trimmed.match(/time:\s*(\S+)/i);
        if (match) currentGroup.timeNow = match[1];
        return;
      }
      if (lower.includes('leadman:')) {
        const index = trimmed.toLowerCase().indexOf('leadman:');
        currentGroup.leadman = trimmed.substring(index + 8).trim();
        return;
      }

      // Skip non-employee rows
      if (lower.includes('total') || lower.includes('nothing follows') || lower.includes('page')) {
        return;
      }

      // Match employee row
      const match = trimmed.match(rowRegex);
      if (match) {
        const rawNo = parseInt(match[1], 10);
        const idNo = match[2];
        const name = match[3].trim();
        const job = match[4];
        const days = parseInt(match[5], 10);
        
        let rawSalaryStr = match[6].replace(/[^\d\.]/g, '');
        // Audit check: Strip thousands dots if they represent misread commas
        const dotCount = (rawSalaryStr.match(/\./g) || []).length;
        if (dotCount === 1) {
          const parts = rawSalaryStr.split('.');
          if (parts[1].length === 3 && parseFloat(rawSalaryStr) < 100) {
            rawSalaryStr = rawSalaryStr.replace('.', '');
          }
        }
        
        const salary = parseFloat(rawSalaryStr) || 0;

        if (name && salary > 0) {
          currentGroup.records.push({
            no: rawNo,
            idNo: idNo,
            name: name,
            job: job,
            days: days,
            totalSalary: salary,
          });
        }
      }
    });

    // Push the final group if it contains records
    if (currentGroup.records.length > 0) {
      groups.push(currentGroup);
    }

    return NextResponse.json({
      success: true,
      groups: groups.map(g => ({
        ...g,
        dateNow: g.dateNow || new Date().toLocaleDateString(),
        timeNow: g.timeNow || new Date().toLocaleTimeString(),
        leadman: g.leadman || '(65) STAFF , CDO',
      }))
    });
  } catch (error: any) {
    console.error('Offline OCR Error:', error);
    if (worker) {
      try {
        await worker.terminate();
      } catch (e) {}
    }
    return NextResponse.json(
      { error: error.message || 'An error occurred during local offline OCR.' },
      { status: 500 }
    );
  }
}
