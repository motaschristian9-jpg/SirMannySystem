import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SirMannySystem - AI Payroll Scanner & Audit',
  description: 'Scan payroll table photos, extract structured records via Gemini AI, mathematically audit sheets, and export professionally styled Excel files.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark">
      <body>{children}</body>
    </html>
  );
}
