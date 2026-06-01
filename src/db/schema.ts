import { sqliteTable, integer, text, real } from 'drizzle-orm/sqlite-core';

export const payrollSheets = sqliteTable('payroll_sheets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  scanDate: text('scan_date').notNull(),
  
  // Scraped Metadata Header Fields
  groupName: text('group_name'),
  payrollType: text('payroll_type'),
  dateRange: text('date_range'),
  dateNow: text('date_now'),
  timeNow: text('time_now'),
  leadman: text('leadman'),
});

export const payrollRecords = sqliteTable('payroll_records', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  sheetId: integer('sheet_id')
    .notNull()
    .references(() => payrollSheets.id, { onDelete: 'cascade' }),
  rowNumber: integer('row_number').notNull(),
  
  // Scraped Employee Fields directly matching the printed photo
  idNo: text('id_no').notNull().default(''),
  employeeName: text('employee_name').notNull(),
  job: text('job').notNull().default(''),
  days: integer('days').notNull().default(0),
  totalSalary: real('total_salary').notNull(),
  
  // Manual Input Deduction Columns
  etasLoan: real('etas_loan').notNull().default(0),
  uniform: real('uniform').notNull().default(0),
  tools: real('tools').notNull().default(0),
  mila: real('mila').notNull().default(0),
  canteen: real('canteen').notNull().default(0),
  
  // Final Net Pay
  netSalary: real('net_salary').notNull(),
  isValid: integer('is_valid').notNull().default(1),
});
