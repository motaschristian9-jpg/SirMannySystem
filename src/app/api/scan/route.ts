import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI, SchemaType } from '@google/generative-ai';

// Initialize Gemini API
const apiKey = process.env.GEMINI_API_KEY || '';
const genAI = new GoogleGenerativeAI(apiKey);

// JSON Schema supporting multiple distinct groups per single photo
const responseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    groups: {
      type: SchemaType.ARRAY,
      description: 'List of distinct payroll groups found in the photo. A photo can contain one or more groups.',
      items: {
        type: SchemaType.OBJECT,
        properties: {
          groupName: {
            type: SchemaType.STRING,
            description: 'The title/group name printed at the header of this section, e.g. "GAISANO CAGAYAN (STAFF GROUP)". Use empty string "" if these rows are spillovers printed at the very top of the page before any header.',
          },
          payrollType: {
            type: SchemaType.STRING,
            description: 'The payroll type printed, e.g. "WEEKLY PAYROLL"',
          },
          dateRange: {
            type: SchemaType.STRING,
            description: 'The date range printed below the weekly payroll header, e.g. "MAY 22, 2026 TO MAY 28, 2026"',
          },
          dateNow: {
            type: SchemaType.STRING,
            description: 'The date printed next to Date: in this group section, e.g. "5/26/2026"',
          },
          timeNow: {
            type: SchemaType.STRING,
            description: 'The time printed next to Time: in this group section, e.g. "1:15:05PM"',
          },
          leadman: {
            type: SchemaType.STRING,
            description: 'The leadman printed next to Leadman: in this group section, e.g. "(65) STAFF , CDO"',
          },
          records: {
            type: SchemaType.ARRAY,
            description: 'List of individual employee rows belonging to this group section. Do NOT include totals.',
            items: {
              type: SchemaType.OBJECT,
              properties: {
                no: {
                  type: SchemaType.INTEGER,
                  description: 'The row sequence under "NO" column',
                },
                idNo: {
                  type: SchemaType.STRING,
                  description: 'The ID Number under the "ID NO" column, e.g. "0440"',
                },
                name: {
                  type: SchemaType.STRING,
                  description: 'The employee name under the "NAME" column, e.g. "ACORIN, REINER ALLEN"',
                },
                job: {
                  type: SchemaType.STRING,
                  description: 'The job code under the "JOB" column, e.g. "DRI"',
                },
                days: {
                  type: SchemaType.INTEGER,
                  description: 'The number of days worked under the "DAYS" column, e.g. 7',
                },
                totalSalary: {
                  type: SchemaType.NUMBER,
                  description: 'The salary amount under the "SALARY" column. E.g. 6675',
                },
              },
              required: ['no', 'idNo', 'name', 'job', 'days', 'totalSalary'],
            },
          },
        },
        required: ['groupName', 'payrollType', 'dateRange', 'dateNow', 'timeNow', 'leadman', 'records'],
      },
    },
  },
  required: ['groups'],
};

export async function POST(request: NextRequest) {
  try {
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Gemini API key is not configured in .env.local.' },
        { status: 500 }
      );
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { error: 'No file uploaded.' },
        { status: 400 }
      );
    }

    // Convert file to base64
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const base64Data = buffer.toString('base64');

    // Initialize Gemini model
    const model = genAI.getGenerativeModel({
      model: 'gemini-2.5-flash',
    });

    const prompt = `
      You are a payroll data extraction expert.
      Your task is to analyze this photo of Gaisano Cagayan weekly payroll.
      
      CRITICAL PAGE STRUCTURE & SPILLOVER RULES:
      - A single printed photo can contain ONE or MULTIPLE distinct group payroll tables printed on top of each other (e.g. STAFF GROUP followed by DRIVER GROUP further down).
      - SPILLOVER ROWS: If there are employee rows printed at the very top of the photo BEFORE the first printed group header of this page (which are spillovers from the previous page's group), you must group them into a distinct group object in "groups" with "groupName": "" (empty string) so we know they are spillovers.
      - For each distinct payroll section you see, you must extract it as a separate group object in the "groups" list:
        1. HEADER METADATA BLOCK for this group:
           - Extract the Group Name (e.g. "GAISANO CAGAYAN (STAFF GROUP)") at the top of this group section. Use empty string "" if it is a spillover section printed at the top before any header.
           - Extract the Payroll Type (e.g. "WEEKLY PAYROLL") for this section.
           - Extract the Date to Date range (e.g. "MAY 22, 2026 TO MAY 28, 2026") for this section.
           - Extract the Date Now (e.g. "5/26/2026") printed for this section.
           - Extract the Time (e.g. "1:15:05PM") printed for this section.
           - Extract the Leadman (e.g. "(65) STAFF , CDO") printed for this section.
           
        2. EMPLOYEE TABLE ROWS under this group header:
           Carefully trace every employee row belonging to this specific group table. Extract columns:
           - Column 1: NO (number, e.g. 33)
           - Column 2: ID NO (string, e.g. "0440")
           - Column 3: NAME (string, e.g. "ACORIN, REINER ALLEN")
           - Column 4: JOB (string, e.g. "DRI")
           - Column 5: DAYS (integer, e.g. 7)
           - Column 6: SALARY (number, e.g. 6675)
      
      CRITICAL NUMBER PARSING RULES:
      - Pay extreme attention to dots '.' and commas ',' in salary values.
      - Salaries in this spreadsheet are in the THOUSANDS (e.g. 6675, 5925, 6700). They are NEVER single digits (like 6.7 or 5.9).
      - Due to print quality, a comma ',' can easily look like a dot '.', or the sheet may use dot as a thousands separator.
      - Therefore, if you see '6.700' or '6.700.00', it represents 6700 (six thousand seven hundred), NOT 6.7.
      - Always return the full numeric value matching the thousands scale (e.g. 6700, 15000). Do NOT truncate or divide them.
      - Strip any currency symbols, commas, or spaces from number fields.
      - Do NOT extract the 'GROUP TOTAL' or 'NOTHING FOLLOWS' lines. Only extract individual employee rows.
      - Perform OCR carefully to avoid confusing numbers.
      
      Output MUST strictly follow the JSON Schema provided.
    `;

    const result = await model.generateContent({
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: file.type,
                data: base64Data,
              },
            },
            {
              text: prompt,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: responseSchema as any,
      },
    });

    const responseText = result.response.text();
    if (!responseText) {
      throw new Error('Gemini API returned an empty response.');
    }

    const extractedData = JSON.parse(responseText);

    return NextResponse.json({
      success: true,
      ...extractedData,
    });
  } catch (error: any) {
    console.error('Scan Error:', error);
    return NextResponse.json(
      { error: error.message || 'An error occurred during scanning.' },
      { status: 500 }
    );
  }
}
