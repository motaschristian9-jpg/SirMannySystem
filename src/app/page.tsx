'use client';

import React, { useState, useEffect, useRef } from 'react';

interface PayrollRecord {
  id?: number;
  rowNumber: number;
  no?: number;
  idNo: string;
  employeeName: string;
  name?: string;
  job: string;
  days: number;
  totalSalary: number;
  etasLoan: number;
  uniform: number;
  tools: number;
  mila: number;
  canteen: number;
  netSalary: number;
  net?: number;
  isValid: number;
}

interface PayrollSheet {
  id: number;
  title: string;
  scanDate: string;
  recordCount: number;
  groupName?: string;
  payrollType?: string;
  dateRange?: string;
  dateNow?: string;
  timeNow?: string;
  leadman?: string;
}

interface UploadedFile {
  id: string;
  name: string;
  file: File;
  imageUrl: string;
  records: PayrollRecord[];
  status: 'pending' | 'scanning' | 'completed' | 'error';
  error?: string;
  sheetTitle: string;
  groupName?: string;
  payrollType?: string;
  dateRange?: string;
  dateNow?: string;
  timeNow?: string;
  leadman?: string;
}

export default function Home() {
  // Theme state
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [engine, setEngine] = useState<'online' | 'offline'>('online');
  const [isMaximized, setIsMaximized] = useState(false);

  // Multi-File Upload Queue States
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);

  // General Loading & Database History States
  const [loading, setLoading] = useState(false);
  const [saveLoading, setSaveLoading] = useState(false);
  const [exportLoading, setExportLoading] = useState(false);
  const [bulkScanning, setBulkScanning] = useState(false);
  const [sheets, setSheets] = useState<PayrollSheet[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<number | null>(null);
  const [saveMessage, setSaveMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Zoom & Pan States (for Left Panel Image Viewer)
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [translate, setTranslate] = useState({ x: 0, y: 0 });
  const imageContainerRef = useRef<HTMLDivElement>(null);

  // Fetch SQLite History on Mount
  useEffect(() => {
    fetchHistory();
  }, []);

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch('/api/sheets');
      const data = await res.json();
      if (data.success) {
        setSheets(data.sheets);
      }
    } catch (err) {
      console.error('Failed to fetch history:', err);
    }
  };

  // Drag and Drop File Handlers (Multi-File Support)
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files) {
      processSelectedFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      processSelectedFiles(e.target.files);
    }
  };

  const processSelectedFiles = (selectedFiles: FileList | File[]) => {
    const newFiles: UploadedFile[] = [];

    // Sort files naturally by filename so page1, page2, page3... are queued in order
    const sortedFileList = Array.from(selectedFiles).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );

    for (let i = 0; i < sortedFileList.length; i++) {
      const file = sortedFileList[i];
      if (!file.type.startsWith('image/')) continue;

      const id = Math.random().toString(36).substring(2, 9);
      const imageUrl = URL.createObjectURL(file);
      const sheetTitle = file.name.substring(0, file.name.lastIndexOf('.')) || `Payroll Scan ${i + 1}`;

      newFiles.push({
        id,
        name: file.name,
        file,
        imageUrl,
        records: [],
        status: 'pending',
        sheetTitle,
      });
    }

    if (newFiles.length > 0) {
      setUploadedFiles((prev) => [...prev, ...newFiles]);
      setActiveSheetId(null);
      // Automatically select the first file in the new batch
      setActiveFileId((prev) => prev || newFiles[0].id);
    }
  };

  const removeFileFromQueue = (id: string) => {
    // Revoke object URL to free memory
    const fileToRemove = uploadedFiles.find((f) => f.id === id);
    if (fileToRemove) {
      URL.revokeObjectURL(fileToRemove.imageUrl);
    }

    const updated = uploadedFiles.filter((f) => f.id !== id);
    setUploadedFiles(updated);

    if (activeFileId === id) {
      setActiveFileId(updated.length > 0 ? updated[0].id : null);
    }
  };

  // Scrapes a single uploaded photo from the list (split groups natively if multiple are found)
  const scanSingleFile = async (id: string) => {
    const index = uploadedFiles.findIndex((f) => f.id === id);
    if (index === -1) return;

    // Update status to scanning
    updateFileState(id, { status: 'scanning', error: undefined });

    try {
      const targetFile = uploadedFiles[index];
      const formData = new FormData();
      formData.append('file', targetFile.file);

      const scanUrl = engine === 'online' ? '/api/scan' : '/api/scan-offline';
      const res = await fetch(scanUrl, {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to scan image.');
      }

      const parsedGroups = data.groups || [];
      if (parsedGroups.length === 0) {
        throw new Error('No payroll groups detected in this photo.');
      }

      // Convert scanned groups into consolidated session files in the queue
      const mergedSessionFiles: UploadedFile[] = parsedGroups.map((g: any) => {
        let rawGroupName = g.groupName || 'GAISANO CAGAYAN (STAFF GROUP)';
        let groupCleanKey = rawGroupName.toUpperCase().trim();
        if (groupCleanKey.includes('GAISANO CAGAYAN')) {
          groupCleanKey = groupCleanKey.replace('GAISANO CAGAYAN', '').replace(/[\(\)]/g, '').trim();
        }

        const mappedRecords = g.records.map((r: any, rIdx: number) => {
          const total = r.totalSalary || r.total_salary || 0;
          const etas = 0;
          const uni = 0;
          const tls = 0;
          const ml = 0;
          const cnt = 0;
          const nPay = total;

          const expectedNet = Number((total - (etas + uni + tls + ml + cnt)).toFixed(2));
          const actualNet = Number(nPay);
          const isValid = Math.abs(expectedNet - actualNet) < 0.01 ? 1 : 0;

          return {
            rowNumber: rIdx + 1,
            idNo: r.idNo || r.id_no || '',
            employeeName: r.name || r.employeeName || 'Unknown Name',
            job: r.job || '',
            days: typeof r.days === 'number' ? r.days : parseInt(r.days, 10) || 0,
            totalSalary: total,
            etasLoan: etas,
            uniform: uni,
            tools: tls,
            mila: ml,
            canteen: cnt,
            netSalary: nPay,
            isValid,
          };
        });

        const mockId = `session_${groupCleanKey.toLowerCase().replace(/\s+/g, '_')}_${Math.random().toString(36).substring(2, 6)}`;
        return {
          id: mockId,
          name: targetFile.name + ` (${groupCleanKey})`,
          file: new File([], ''),
          imageUrl: targetFile.imageUrl,
          records: mappedRecords,
          status: 'completed',
          sheetTitle: `Gaisano ${groupCleanKey || 'Group'} Payroll`,
          groupName: rawGroupName,
          payrollType: g.payrollType || 'WEEKLY PAYROLL',
          dateRange: g.dateRange || 'MAY 22, 2026 TO MAY 28, 2026',
          dateNow: g.dateNow || new Date().toLocaleDateString(),
          timeNow: g.timeNow || new Date().toLocaleTimeString(),
          leadman: g.leadman || '(65) STAFF , CDO',
        };
      });

      // Remove raw file and insert parsed group sessions
      setUploadedFiles((prev) => {
        const withoutTarget = prev.filter(f => f.id !== id);
        return [...withoutTarget, ...mergedSessionFiles];
      });

      if (mergedSessionFiles.length > 0) {
        setActiveFileId(mergedSessionFiles[0].id);
      }
    } catch (err: any) {
      updateFileState(id, {
        status: 'error',
        error: err.message || 'An unexpected error occurred.',
      });
    }
  };

  // Scrape and automatically merge multiple pages belonging to the same Group Name
  const handleScrapeAndMerge = async () => {
    const pendingFiles = uploadedFiles
      .filter((f) => f.status === 'pending' || f.status === 'error')
      // Ensure strict natural sorting by filename (page1, page2, page3...)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

    if (pendingFiles.length === 0) return;
    
    setBulkScanning(true);
    setLoading(true);

    try {
      // Temporary store for group-wise data as we scan
      const groupMergeMap: {
        [groupClean: string]: {
          sheetTitle: string;
          groupName: string;
          payrollType: string;
          dateRange: string;
          dateNow: string;
          timeNow: string;
          leadman: string;
          records: PayrollRecord[];
          imageUrls: string[]; // hold all page image previews
          fileNames: string[];
          rowNoCounter: number;
        }
      } = {};

      // Keep track of the active group key across pages in sequence
      let lastActiveGroupKey = '';

      for (let i = 0; i < pendingFiles.length; i++) {
        const fileItem = pendingFiles[i];
        
        // Set file status to scanning
        updateFileState(fileItem.id, { status: 'scanning', error: undefined });

        const formData = new FormData();
        formData.append('file', fileItem.file);

        const scanUrl = engine === 'online' ? '/api/scan' : '/api/scan-offline';
        const res = await fetch(scanUrl, {
          method: 'POST',
          body: formData,
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(`Failed scanning ${fileItem.name}: ${errData.error || 'Server error'}`);
        }

        const data = await res.json();

        // data holds a list of groups (supporting multiple groups in a single photo)
        const parsedGroups = data.groups || [];

        parsedGroups.forEach((g: any) => {
          let rawGroupName = (g.groupName || '').trim();
          let groupCleanKey = '';

          if (rawGroupName) {
            // Standardize the group name key for merging (e.g. "GAISANO CAGAYAN (MOTAS GROUP)" -> "MOTAS GROUP")
            groupCleanKey = rawGroupName.toUpperCase();
            if (groupCleanKey.includes('GAISANO CAGAYAN')) {
              groupCleanKey = groupCleanKey.replace('GAISANO CAGAYAN', '').trim();
            }
            groupCleanKey = groupCleanKey.replace(/[\(\)]/g, '').trim();
            
            // Update the last active group key
            lastActiveGroupKey = groupCleanKey;
          } else {
            // This is a spillover section (groupName is empty string "")
            // Inherit the last active group key if it exists
            if (lastActiveGroupKey) {
              groupCleanKey = lastActiveGroupKey;
              rawGroupName = `GAISANO CAGAYAN (${groupCleanKey})`;
            } else {
              // Fallback default if we start with spillover on page 1
              groupCleanKey = 'STAFF GROUP';
              rawGroupName = 'GAISANO CAGAYAN (STAFF GROUP)';
              lastActiveGroupKey = groupCleanKey;
            }
          }

          if (!groupMergeMap[groupCleanKey]) {
            // Initialize new group merge block
            const sheetTitle = `Gaisano ${groupCleanKey || 'Group'} Payroll`;
            groupMergeMap[groupCleanKey] = {
              sheetTitle,
              groupName: rawGroupName,
              payrollType: g.payrollType || 'WEEKLY PAYROLL',
              dateRange: g.dateRange || 'MAY 22, 2026 TO MAY 28, 2026',
              dateNow: g.dateNow || new Date().toLocaleDateString(),
              timeNow: g.timeNow || new Date().toLocaleTimeString(),
              leadman: g.leadman || '(65) STAFF , CDO',
              records: [],
              imageUrls: [fileItem.imageUrl],
              fileNames: [fileItem.name],
              rowNoCounter: 1,
            };
          } else {
            if (!groupMergeMap[groupCleanKey].fileNames.includes(fileItem.name)) {
              groupMergeMap[groupCleanKey].imageUrls.push(fileItem.imageUrl);
              groupMergeMap[groupCleanKey].fileNames.push(fileItem.name);
            }
          }

          const currentGroup = groupMergeMap[groupCleanKey];

          // Map and append records with a continuous sequence
          const pageRecords = g.records.map((r: any) => {
            const total = r.totalSalary || r.total_salary || 0;
            const etas = 0;
            const uni = 0;
            const tls = 0;
            const ml = 0;
            const cnt = 0;
            const nPay = total;

            const expectedNet = Number((total - (etas + uni + tls + ml + cnt)).toFixed(2));
            const actualNet = Number(nPay);
            const isValid = Math.abs(expectedNet - actualNet) < 0.01 ? 1 : 0;

            const recordRowNo = currentGroup.rowNoCounter++;

            return {
              rowNumber: recordRowNo,
              idNo: r.idNo || r.id_no || '',
              employeeName: r.name || r.employeeName || 'Unknown Name',
              job: r.job || '',
              days: typeof r.days === 'number' ? r.days : parseInt(r.days, 10) || 0,
              totalSalary: total,
              etasLoan: etas,
              uniform: uni,
              tools: tls,
              mila: ml,
              canteen: cnt,
              netSalary: nPay,
              isValid,
            };
          });

          currentGroup.records = [...currentGroup.records, ...pageRecords];
        });

        updateFileState(fileItem.id, { status: 'completed' });
      }

      // Convert the groupMergeMap into active session files
      const mergedSessionFiles: UploadedFile[] = Object.entries(groupMergeMap).map(([groupCleanKey, mergedData]) => {
        const mockId = `session_${groupCleanKey.toLowerCase().replace(/\s+/g, '_')}_${Math.random().toString(36).substring(2, 6)}`;
        return {
          id: mockId,
          name: mergedData.fileNames.join(' + '),
          file: new File([], ''), // empty mock
          imageUrl: mergedData.imageUrls[0], // first page as preview
          records: mergedData.records,
          status: 'completed',
          sheetTitle: mergedData.sheetTitle,
          groupName: mergedData.groupName,
          payrollType: mergedData.payrollType,
          dateRange: mergedData.dateRange,
          dateNow: mergedData.dateNow,
          timeNow: mergedData.timeNow,
          leadman: mergedData.leadman,
        };
      });

      // Update uploaded files queue to represent ONLY the consolidated group sessions
      setUploadedFiles((prev) => {
        const alreadyCompleted = prev.filter(f => f.status === 'completed' && !pendingFiles.some(pf => pf.id === f.id));
        return [...alreadyCompleted, ...mergedSessionFiles];
      });

      if (mergedSessionFiles.length > 0) {
        setActiveFileId(mergedSessionFiles[0].id);
        alert(`Successfully scraped and merged ${pendingFiles.length} pages into ${mergedSessionFiles.length} distinct group spreadsheet(s) in correct order!`);
      }
    } catch (err: any) {
      alert(err.message || 'An error occurred during group-merge batch scanning.');
    } finally {
      setBulkScanning(false);
      setLoading(false);
    }
  };

  const updateFileState = (id: string, updates: Partial<UploadedFile>) => {
    setUploadedFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...updates } : f))
    );
  };

  // Cell modifications inside spreadsheet
  const handleCellChange = (field: keyof PayrollRecord, value: string | number) => {
    if (!activeFileId) return;

    setUploadedFiles((prev) =>
      prev.map((file) => {
        if (file.id !== activeFileId) return file;

        // Clone records
        const updatedRecords = [...file.records];
        const recordIndex = updatedRecords.findIndex((_, i) => i === activeRecordIndex);
        if (recordIndex === -1) return file;

        const record = { ...updatedRecords[recordIndex] };

        if (field === 'employeeName') {
          record.employeeName = String(value);
        } else if (field === 'idNo') {
          record.idNo = String(value);
        } else if (field === 'job') {
          record.job = String(value);
        } else {
          const numericVal = value === '' ? 0 : Number(value);
          const safeVal = isNaN(numericVal) ? 0 : numericVal;
          (record as any)[field] = safeVal;
        }

        // Auto compute netSalary if user modified any field other than netSalary itself
        if (field !== 'netSalary') {
          record.netSalary = Number(
            (
              record.totalSalary -
              (record.etasLoan + record.uniform + record.tools + record.mila + record.canteen)
            ).toFixed(2)
          );
        }

        // Audit recalculation
        const expectedNet = Number(
          (
            record.totalSalary -
            (record.etasLoan + record.uniform + record.tools + record.mila + record.canteen)
          ).toFixed(2)
        );
        const actualNet = Number(record.netSalary);
        record.isValid = Math.abs(expectedNet - actualNet) < 0.01 ? 1 : 0;

        updatedRecords[recordIndex] = record;
        return { ...file, records: updatedRecords };
      })
    );
  };

  // Tracking currently selected cell record during map loop
  let activeRecordIndex = 0;

  const addRow = () => {
    if (!activeFileId) return;

    setUploadedFiles((prev) =>
      prev.map((file) => {
        if (file.id !== activeFileId) return file;

        const nextNo =
          file.records.length > 0 ? Math.max(...file.records.map((r) => r.rowNumber)) + 1 : 1;

        const newRecord: PayrollRecord = {
          rowNumber: nextNo,
          idNo: '',
          employeeName: 'New Employee',
          job: '',
          days: 7,
          totalSalary: 0,
          etasLoan: 0,
          uniform: 0,
          tools: 0,
          mila: 0,
          canteen: 0,
          netSalary: 0,
          isValid: 1,
        };

        return { ...file, records: [...file.records, newRecord] };
      })
    );
  };

  const deleteRow = (index: number) => {
    if (!activeFileId) return;

    setUploadedFiles((prev) =>
      prev.map((file) => {
        if (file.id !== activeFileId) return file;
        return { ...file, records: file.records.filter((_, i) => i !== index) };
      })
    );
  };

  // Load past sheet from history (SQLite)
  const loadSheetFromHistory = async (id: number) => {
    setLoading(true);
    setActiveSheetId(id);
    setActiveFileId(null);

    try {
      const res = await fetch(`/api/sheets/${id}`);
      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to load historical sheet.');
      }

      // Convert historical sheet into session file model so they can interact on UI
      const mockFileId = `history_${id}`;
      const mappedRecords = data.records.map((r: any) => ({
        rowNumber: r.rowNumber,
        idNo: r.idNo || '',
        employeeName: r.employeeName,
        job: r.job || '',
        days: r.days || 0,
        totalSalary: r.totalSalary,
        etasLoan: r.etasLoan,
        uniform: r.uniform,
        tools: r.tools,
        mila: r.mila,
        canteen: r.canteen,
        netSalary: r.netSalary,
        isValid: r.isValid,
      }));

      // Create session file
      const historicalSessionFile: UploadedFile = {
        id: mockFileId,
        name: data.sheet.title,
        file: new File([], ''), // empty mock
        imageUrl: '', // no image for historical sheet
        records: mappedRecords,
        status: 'completed',
        sheetTitle: data.sheet.title,
        groupName: data.sheet.groupName || 'GAISANO CAGAYAN (STAFF GROUP)',
        payrollType: data.sheet.payrollType || 'WEEKLY PAYROLL',
        dateRange: data.sheet.dateRange || 'MAY 22, 2026 TO MAY 28, 2026',
        dateNow: data.sheet.dateNow || '',
        timeNow: data.sheet.timeNow || '',
        leadman: data.sheet.leadman || '',
      };

      setUploadedFiles([historicalSessionFile]);
      setActiveFileId(mockFileId);
    } catch (err: any) {
      alert(err.message || 'Failed to load history records.');
    } finally {
      setLoading(false);
    }
  };

  // Delete historical sheet from SQLite
  const deleteSheetFromHistory = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this payroll sheet from history?')) return;

    try {
      const res = await fetch(`/api/sheets/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        if (activeFileId === `history_${id}`) {
          setUploadedFiles([]);
          setActiveFileId(null);
          setActiveSheetId(null);
        }
        fetchHistory();
      } else {
        alert(data.error || 'Failed to delete sheet.');
      }
    } catch (err) {
      console.error(err);
      alert('Network error deleting sheet.');
    }
  };

  // Save active session file to SQLite local database
  const handleSaveToDatabase = async () => {
    const activeFile = uploadedFiles.find((f) => f.id === activeFileId);
    if (!activeFile || activeFile.records.length === 0) return;

    setSaveLoading(true);
    setSaveMessage(null);

    try {
      const res = await fetch('/api/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeFile.sheetTitle,
          groupName: activeFile.groupName || '',
          payrollType: activeFile.payrollType || '',
          dateRange: activeFile.dateRange || '',
          dateNow: activeFile.dateNow || '',
          timeNow: activeFile.timeNow || '',
          leadman: activeFile.leadman || '',
          records: activeFile.records,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to save payroll.');
      }

      setSaveMessage({ type: 'success', text: 'Payroll saved successfully to SQLite local database!' });
      
      // If we saved a fresh scan, update active file ID to history session ID to avoid duplicates
      if (activeFileId && !activeFileId.startsWith('history_')) {
        updateFileState(activeFileId, { id: `history_${data.sheet.id}` });
        setActiveFileId(`history_${data.sheet.id}`);
      }
      
      setActiveSheetId(data.sheet.id);
      fetchHistory();
      setTimeout(() => setSaveMessage(null), 5000);
    } catch (err: any) {
      setSaveMessage({ type: 'error', text: err.message || 'An error occurred while saving.' });
    } finally {
      setSaveLoading(false);
    }
  };

  // Export active session file to Excel (.xlsx)
  const handleExportToExcel = async () => {
    const activeFile = uploadedFiles.find((f) => f.id === activeFileId);
    if (!activeFile || activeFile.records.length === 0) return;

    setExportLoading(true);

    try {
      const res = await fetch('/api/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: activeFile.sheetTitle,
          groupName: activeFile.groupName || '',
          payrollType: activeFile.payrollType || '',
          dateRange: activeFile.dateRange || '',
          dateNow: activeFile.dateNow || '',
          timeNow: activeFile.timeNow || '',
          leadman: activeFile.leadman || '',
          records: activeFile.records,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Excel generation failed.');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      
      // Auto simplify name to: [cleaned_group_name]_payroll.xlsx
      let fileName = 'payroll.xlsx';
      if (activeFile.groupName) {
        let groupClean = activeFile.groupName.toUpperCase();
        if (groupClean.includes('GAISANO CAGAYAN')) {
          groupClean = groupClean.replace('GAISANO CAGAYAN', '').trim();
        }
        groupClean = groupClean.replace(/[\(\)]/g, '').trim();
        const baseName = groupClean.replace(/[^a-zA-Z0-9\s]/g, '').trim().replace(/\s+/g, '_').toLowerCase();
        fileName = `${baseName || 'group'}_payroll.xlsx`;
      } else {
        fileName = `${activeFile.sheetTitle.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_payroll.xlsx`;
      }

      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err.message || 'An error occurred during Excel export.');
    } finally {
      setExportLoading(false);
    }
  };

  // Export all saved sheets grouped together in a single multi-tab workbook
  const handleBatchExportAll = async () => {
    if (sheets.length === 0) return;
    setExportLoading(true);

    try {
      const sheetIds = sheets.map(s => s.id);
      const res = await fetch('/api/export-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheetIds }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || 'Consolidated batch Excel generation failed.');
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gaisano_consolidated_batch_payroll.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      alert(err.message || 'An error occurred during batch Excel export.');
    } finally {
      setExportLoading(false);
    }
  };

  // Helper helper to group historical sheets by their group names
  const getGroupedSheets = () => {
    const grouped: { [key: string]: PayrollSheet[] } = {};
    sheets.forEach((sheet) => {
      let gName = sheet.groupName || 'GAISANO CAGAYAN (STAFF GROUP)';
      gName = gName.toUpperCase().trim();
      if (!grouped[gName]) {
        grouped[gName] = [];
      }
      grouped[gName].push(sheet);
    });
    return grouped;
  };

  // Drag and pan left image zoomer
  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom === 1) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - translate.x, y: e.clientY - translate.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setTranslate({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y,
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const adjustZoom = (amount: number) => {
    setZoom((prev) => {
      const next = Math.min(Math.max(prev + amount, 1), 4);
      if (next === 1) {
        setTranslate({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const resetImageZoom = () => {
    setZoom(1);
    setTranslate({ x: 0, y: 0 });
  };

  // Calculations for active session file
  const activeFile = uploadedFiles.find((f) => f.id === activeFileId);
  
  const getColumnTotal = (key: keyof PayrollRecord) => {
    if (!activeFile) return 0;
    return activeFile.records.reduce((sum, r) => sum + (Number(r[key]) || 0), 0);
  };

  const invalidCount = activeFile ? activeFile.records.filter((r) => !r.isValid).length : 0;
  const unscannedCount = uploadedFiles.filter((f) => f.status === 'pending').length;

  return (
    <div className="app-container" style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      
      {/* 🚀 Premium Header */}
      <header className="app-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{
            background: 'linear-gradient(135deg, #0ea5e9, #2563eb)',
            width: '38px',
            height: '38px',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(14, 165, 233, 0.3)'
          }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
          </div>
          <div>
            <h1 style={{ fontSize: '18px', fontWeight: '700', lineHeight: 1.1 }}>SirMannySystem</h1>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Batch Scrape & Audit Dashboard</span>
          </div>
        </div>

        {/* Toolbar Title & Configs */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          {activeFile && (
            <input
              type="text"
              value={activeFile.sheetTitle}
              onChange={(e) => updateFileState(activeFile.id, { sheetTitle: e.target.value })}
              style={{
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
                fontSize: '13px',
                fontWeight: '500',
                padding: '6px 12px',
                borderRadius: '6px',
                outline: 'none',
                width: '240px',
              }}
              title="Payroll Document Title"
            />
          )}

          {/* Theme Toggle Button */}
          <button
            onClick={toggleTheme}
            style={{
              background: 'var(--bg-tertiary)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              width: '36px',
              height: '36px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'var(--text-primary)'
            }}
            title="Toggle Light/Dark Theme"
          >
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Main Container */}
      <div className="workspace">
        
        {/* 📚 Left Sidebar: SQLite History */}
        <aside className="sidebar">
          <div style={{ padding: '20px 16px', borderBottom: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <h2 style={{ fontSize: '14px', color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Scan History</h2>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Saved Local Sheets in SQLite</span>
            
            {sheets.length > 0 && (
              <button
                onClick={handleBatchExportAll}
                disabled={exportLoading}
                style={{
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  border: 'none',
                  color: 'white',
                  fontSize: '11px',
                  fontWeight: '700',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  cursor: exportLoading ? 'not-allowed' : 'pointer',
                  width: '100%',
                  marginTop: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  boxShadow: '0 4px 10px rgba(16, 185, 129, 0.2)'
                }}
              >
                📥 Batch Export All Groups
              </button>
            )}
          </div>

          <div style={{ flex: 1, padding: '12px', overflowY: 'auto' }}>
            {sheets.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                No history found.<br />Scan a payroll photo and save it to begin.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                {Object.entries(getGroupedSheets()).map(([groupName, groupSheets]) => (
                  <div key={groupName} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {/* Group Header Label */}
                    <div style={{
                      fontSize: '10px',
                      fontWeight: '800',
                      color: 'var(--accent-cyan)',
                      background: 'rgba(14, 165, 233, 0.05)',
                      padding: '6px 10px',
                      borderRadius: '6px',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      borderLeft: '3px solid var(--accent-cyan)'
                    }} title={groupName}>
                      {groupName}
                    </div>

                    <ul style={{ listStyle: 'none', display: 'flex', flexDirection: 'column', gap: '6px', paddingLeft: '4px' }}>
                      {groupSheets.map((sheet) => (
                        <li
                          key={sheet.id}
                          onClick={() => loadSheetFromHistory(sheet.id)}
                          style={{
                            padding: '8px 10px',
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: activeSheetId === sheet.id ? 'var(--accent-cyan)' : 'transparent',
                            background: activeSheetId === sheet.id ? 'var(--accent-cyan-glow)' : 'var(--bg-tertiary)',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <div style={{ overflow: 'hidden', flex: 1, marginRight: '6px' }}>
                            <p style={{
                              fontSize: '11px',
                              fontWeight: '600',
                              color: 'var(--text-primary)',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden'
                            }}>
                              {sheet.dateRange || sheet.title}
                            </p>
                            <span style={{ fontSize: '9px', color: 'var(--text-secondary)' }}>
                              {sheet.recordCount} records • {sheet.dateNow || new Date(sheet.scanDate).toLocaleDateString()}
                            </span>
                          </div>
                          <button
                            onClick={(e) => deleteSheetFromHistory(e, sheet.id)}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              padding: '2px',
                            }}
                            title="Delete History Sheet"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* 💻 Center / Main workspace */}
        <main className="main-workspace">
          {uploadedFiles.length === 0 ? (
            /* 📂 Blank Multi-File Upload Landing Page */
            <div style={{
              flex: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '40px',
            }}>
              <div
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                className="glass-panel"
                style={{
                  maxWidth: '580px',
                  width: '100%',
                  padding: '54px 36px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  cursor: 'pointer',
                  position: 'relative',
                }}
              >
                <input
                  type="file"
                  id="payroll-upload-input-landing"
                  onChange={handleFileChange}
                  accept="image/*"
                  multiple
                  style={{ display: 'none' }}
                />
                
                <label htmlFor="payroll-upload-input-landing" style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{
                    background: 'var(--accent-cyan-glow)',
                    width: '76px',
                    height: '76px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '20px',
                    border: '1px solid rgba(14, 165, 233, 0.2)',
                  }}>
                    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="2">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                  </div>
                  <h3 style={{ fontSize: '20px', color: 'var(--text-primary)', marginBottom: '8px' }}>
                    Upload Multiple Payroll Photos
                  </h3>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '24px', maxWidth: '420px' }}>
                    Drag & drop your payroll table images here, or <span style={{ color: 'var(--accent-cyan)', fontWeight: '600' }}>browse files</span>.<br />Select one or more photos to batch process.
                  </p>
                </label>
              </div>
            </div>
          ) : (
            /* 🖥️ Batch Workspace Grid */
            <div className="split-container" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
              
              {/* 📑 Premium Uploads Queue Bar */}
              <div style={{
                background: 'var(--bg-secondary)',
                borderBottom: '1px solid var(--border-color)',
                padding: '12px 24px',
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                overflowX: 'auto',
                minHeight: '84px',
                zIndex: 10,
              }}>
                <span style={{ fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  Session Queue:
                </span>

                <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                  {uploadedFiles.map((fileItem) => {
                    const isActive = fileItem.id === activeFileId;
                    const isPending = fileItem.status === 'pending';
                    const isScanning = fileItem.status === 'scanning';
                    const isCompleted = fileItem.status === 'completed';
                    const isError = fileItem.status === 'error';

                    return (
                      <div
                        key={fileItem.id}
                        onClick={() => {
                          setActiveFileId(fileItem.id);
                          setZoom(1);
                          setTranslate({ x: 0, y: 0 });
                        }}
                        style={{
                          height: '52px',
                          minWidth: '180px',
                          maxWidth: '240px',
                          borderRadius: '8px',
                          background: isActive ? 'var(--bg-tertiary)' : 'rgba(255,255,255,0.02)',
                          border: '1px solid',
                          borderColor: isActive ? 'var(--accent-cyan)' : 'var(--border-color)',
                          display: 'flex',
                          alignItems: 'center',
                          padding: '0 8px 0 6px',
                          cursor: 'pointer',
                          position: 'relative',
                        }}
                      >
                        {/* Miniature Preview Thumbnail */}
                        {fileItem.imageUrl ? (
                          <img
                            src={fileItem.imageUrl}
                            alt=""
                            style={{
                              width: '36px',
                              height: '36px',
                              borderRadius: '4px',
                              objectFit: 'cover',
                              marginRight: '8px',
                              border: '1px solid var(--border-color)',
                            }}
                          />
                        ) : (
                          <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '4px',
                            background: 'var(--bg-primary)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginRight: '8px',
                          }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            </svg>
                          </div>
                        )}

                        <div style={{ flex: 1, minWidth: 0, marginRight: '4px' }}>
                          <p style={{
                            fontSize: '11px',
                            fontWeight: '600',
                            color: 'var(--text-primary)',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden'
                          }}>
                            {fileItem.sheetTitle}
                          </p>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {/* Small status indicators */}
                            <span style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: isCompleted ? 'var(--accent-success)' : isScanning ? 'var(--accent-cyan)' : isError ? 'var(--accent-error)' : 'var(--text-muted)'
                            }}></span>
                            <span style={{ fontSize: '9px', color: 'var(--text-secondary)', textTransform: 'capitalize' }}>
                              {fileItem.status}
                            </span>
                          </div>
                        </div>

                        {/* Close button to remove from queue */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFileFromQueue(fileItem.id);
                          }}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '2px',
                          }}
                        >
                          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                          </svg>
                        </button>
                      </div>
                    );
                  })}

                  {/* Add more files thumbnail input */}
                  <input
                    type="file"
                    id="payroll-upload-input-queue"
                    onChange={handleFileChange}
                    accept="image/*"
                    multiple
                    style={{ display: 'none' }}
                  />
                  <label htmlFor="payroll-upload-input-queue" style={{
                    height: '52px',
                    width: '52px',
                    borderRadius: '8px',
                    background: 'rgba(255,255,255,0.01)',
                    border: '1px dashed var(--border-color)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    color: 'var(--text-secondary)'
                  }}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                  </label>
                </div>

                {/* Bulk Action button */}
                {unscannedCount > 0 && (
                  <button
                    onClick={handleScrapeAndMerge}
                    disabled={bulkScanning}
                    style={{
                      marginLeft: 'auto',
                      background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                      border: 'none',
                      color: 'white',
                      fontSize: '11px',
                      fontWeight: '700',
                      padding: '8px 14px',
                      borderRadius: '6px',
                      cursor: bulkScanning ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      boxShadow: '0 4px 12px rgba(14, 165, 233, 0.2)',
                      whiteSpace: 'nowrap'
                    }}
                  >
                    {bulkScanning ? 'Scraping & Merging...' : `⚡ Scrape & Merge by Group Name (${unscannedCount})`}
                  </button>
                )}
              </div>

              {/* Main side-by-side workspace split panels */}
              <div className="split-container" style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
                
                {/* 🔍 LEFT PANEL: Selected Image Viewer (hidden when maximized) */}
                {!isMaximized && (
                  <div className="panel-left">
                  <div style={{
                    padding: '12px 16px',
                    background: 'var(--bg-secondary)',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    zIndex: 20,
                  }}>
                    <span style={{ fontSize: '11px', fontWeight: '700', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                      Selected Photo Viewer
                    </span>

                    {activeFile && activeFile.imageUrl && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button onClick={() => adjustZoom(0.25)} style={{ padding: '4px 8px', borderRadius: '4px', background: 'var(--bg-tertiary)', border: 'none', color: 'white', cursor: 'pointer', fontSize: '12px' }}>Zoom +</button>
                        <button onClick={() => adjustZoom(-0.25)} style={{ padding: '4px 8px', borderRadius: '4px', background: 'var(--bg-tertiary)', border: 'none', color: 'white', cursor: 'pointer', fontSize: '12px' }}>Zoom -</button>
                        <button onClick={resetImageZoom} style={{ padding: '4px 8px', borderRadius: '4px', background: 'var(--bg-tertiary)', border: 'none', color: 'white', cursor: 'pointer', fontSize: '12px' }}>Reset</button>
                      </div>
                    )}
                  </div>

                  <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
                    {activeFile && activeFile.imageUrl ? (
                      <div
                        ref={imageContainerRef}
                        className="image-zoomer"
                        onMouseDown={handleMouseDown}
                        onMouseMove={handleMouseMove}
                        onMouseUp={handleMouseUp}
                        onMouseLeave={handleMouseUp}
                      >
                        <img
                          src={activeFile.imageUrl}
                          alt="Payroll document to scrape"
                          style={{
                            transform: `translate(${translate.x}px, ${translate.y}px) scale(${zoom})`,
                          }}
                        />
                      </div>
                    ) : (
                      <div style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: '100%',
                        padding: '40px',
                        color: 'var(--text-muted)',
                        textAlign: 'center',
                      }}>
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" style={{ marginBottom: '16px' }}>
                          <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                          <line x1="9" y1="3" x2="9" y2="21" />
                        </svg>
                        <p style={{ fontSize: '13px' }}>
                          Viewing historical SQLite sheet records.<br />Image preview is only available when uploading new scans.
                        </p>
                      </div>
                    )}
                  </div>

                  {activeFile && activeFile.status === 'pending' && (
                    /* Floating Overlay: Scan Active File */
                    <div style={{
                      position: 'absolute',
                      bottom: '24px',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      zIndex: 30,
                      width: 'calc(100% - 48px)',
                      maxWidth: '360px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}>
                      {/* Engine Selector */}
                      <div style={{
                        display: 'flex',
                        background: 'rgba(15, 23, 42, 0.85)',
                        border: '1px solid var(--border-color)',
                        borderRadius: '10px',
                        padding: '3px',
                        justifyContent: 'space-between',
                        gap: '4px',
                        backdropFilter: 'blur(8px)',
                      }}>
                        <button
                          type="button"
                          onClick={() => setEngine('online')}
                          style={{
                            flex: 1,
                            background: engine === 'online' ? 'var(--accent-cyan)' : 'transparent',
                            border: 'none',
                            color: engine === 'online' ? 'white' : 'var(--text-secondary)',
                            borderRadius: '8px',
                            padding: '6px',
                            fontSize: '11px',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          ☁️ Online AI
                        </button>
                        <button
                          type="button"
                          onClick={() => setEngine('offline')}
                          style={{
                            flex: 1,
                            background: engine === 'offline' ? 'var(--accent-cyan)' : 'transparent',
                            border: 'none',
                            color: engine === 'offline' ? 'white' : 'var(--text-secondary)',
                            borderRadius: '8px',
                            padding: '6px',
                            fontSize: '11px',
                            fontWeight: '700',
                            cursor: 'pointer',
                          }}
                        >
                          💻 Offline WASM
                        </button>
                      </div>

                      <button
                        onClick={() => scanSingleFile(activeFile.id)}
                        style={{
                          width: '100%',
                          background: 'linear-gradient(135deg, #0ea5e9, #0284c7)',
                          border: 'none',
                          color: 'white',
                          fontWeight: '600',
                          fontSize: '14px',
                          padding: '14px 20px',
                          borderRadius: '12px',
                          cursor: 'pointer',
                          boxShadow: '0 10px 25px -5px rgba(14, 165, 233, 0.4)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                        }}
                      >
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                        </svg>
                        Scrape Data from this Photo
                      </button>
                    </div>
                  )}

                  {activeFile && activeFile.status === 'scanning' && (
                    /* Floating Overlay: Scanning progress spinner */
                    <div style={{
                      position: 'absolute',
                      bottom: '24px',
                      left: '50%',
                      transform: 'translateX(-50%)',
                      zIndex: 30,
                      width: 'calc(100% - 48px)',
                      maxWidth: '360px',
                    }}>
                      <div style={{
                        background: 'rgba(15, 23, 42, 0.9)',
                        backdropFilter: 'blur(8px)',
                        border: '1px solid var(--border-color)',
                        color: 'white',
                        padding: '14px 20px',
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '12px',
                        boxShadow: '0 10px 25px -5px rgba(0,0,0,0.5)',
                      }}>
                        <svg className="loading-spinner" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="3">
                          <circle cx="12" cy="12" r="10" /><path d="M12 2a10 10 0 0 1 10 10" />
                        </svg>
                        <span style={{ fontSize: '13px', fontWeight: '600' }}>AI scraping in progress...</span>
                      </div>
                    </div>
                  )}
                </div>
                )}

                {/* 📊 RIGHT PANEL: Spreadsheet Grid Workspace */}
                <div className="panel-right" style={{ padding: '24px', display: 'flex', flexDirection: 'column' }}>
                  
                  {activeFile && activeFile.status === 'error' && (
                    <div style={{
                      background: 'var(--accent-error-glow)',
                      border: '1px solid rgba(239, 68, 68, 0.2)',
                      padding: '16px',
                      borderRadius: '10px',
                      color: 'var(--accent-error)',
                      fontSize: '13px',
                      marginBottom: '20px',
                    }}>
                      <strong>Extraction Error:</strong> {activeFile.error}
                      <button
                        onClick={() => scanSingleFile(activeFile.id)}
                        style={{
                          display: 'block',
                          marginTop: '10px',
                          background: 'var(--accent-error)',
                          border: 'none',
                          color: 'white',
                          fontSize: '11px',
                          fontWeight: '600',
                          padding: '6px 12px',
                          borderRadius: '4px',
                          cursor: 'pointer'
                        }}
                      >
                        Retry Scrape
                      </button>
                    </div>
                  )}

                  {!activeFile ? (
                    <div style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted)',
                      textAlign: 'center',
                      border: '2px dashed var(--border-color)',
                      borderRadius: '16px',
                    }}>
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginBottom: '16px' }}>
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      </svg>
                      <p style={{ fontSize: '13px' }}>Select an uploaded photo from the horizontal queue above<br />to edit its spreadsheet and audit details.</p>
                    </div>
                  ) : activeFile.status === 'pending' || activeFile.status === 'scanning' ? (
                    /* Display loading state */
                    <div style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-secondary)'
                    }}>
                      <svg className="loading-spinner" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--accent-cyan)" strokeWidth="2.5" style={{ marginBottom: '20px' }}>
                        <circle cx="12" cy="12" r="10" />
                        <path d="M12 2a10 10 0 0 1 10 10" />
                      </svg>
                      <p style={{ fontSize: '14px', fontWeight: '500' }}>
                        {activeFile.status === 'pending' ? 'Pending Scrape Request...' : engine === 'online' ? 'Analyzing spreadsheet layout and numbers...' : 'Running local OCR optical text character reading...'}
                      </p>
                      <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                        {engine === 'online' ? 'Powered by Google Gemini 2.5 Flash Vision API' : 'Powered by Local Tesseract.js WebAssembly Engine (100% Offline)'}
                      </p>
                    </div>
                  ) : activeFile.records.length === 0 ? (
                    <div style={{
                      flex: 1,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted)',
                      textAlign: 'center',
                      border: '2px dashed var(--border-color)',
                      borderRadius: '16px',
                    }}>
                      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginBottom: '16px' }}>
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
                      </svg>
                      <p style={{ fontSize: '13px' }}>Scrape has completed, but no rows were found.<br />You can click <strong>"Add Row"</strong> below to create entries manually.</p>
                      <button
                        onClick={addRow}
                        style={{
                          marginTop: '16px',
                          padding: '8px 16px',
                          background: 'var(--bg-secondary)',
                          border: '1px solid var(--border-color)',
                          borderRadius: '6px',
                          color: 'white',
                          cursor: 'pointer',
                          fontSize: '12px'
                        }}
                      >
                        Add Manual Row
                      </button>
                    </div>
                  ) : (
                    /* 🗃️ Active Scraped Grid Workspace */
                    <>
                      {/* 📋 Gaisano Cagayan Payroll Header Block Card */}
                      <div className="glass-panel" style={{
                        padding: '16px 20px',
                        marginBottom: '20px',
                        border: '1px solid var(--border-color)',
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderRadius: '12px'
                      }}>
                        <h4 style={{ fontSize: '11px', fontWeight: '800', textTransform: 'uppercase', color: 'var(--accent-cyan)', letterSpacing: '0.05em', marginBottom: '12px' }}>
                          Gaisano Cagayan Weekly Payroll Header Metadata
                        </h4>
                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                          gap: '16px',
                        }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>GROUP NAME</label>
                            <input
                              type="text"
                              value={activeFile.groupName || ''}
                              onChange={(e) => updateFileState(activeFile.id, { groupName: e.target.value })}
                              style={{
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                outline: 'none'
                              }}
                              placeholder="e.g. GAISANO CAGAYAN (STAFF GROUP)"
                            />
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>PAYROLL TYPE</label>
                            <input
                              type="text"
                              value={activeFile.payrollType || ''}
                              onChange={(e) => updateFileState(activeFile.id, { payrollType: e.target.value })}
                              style={{
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                outline: 'none'
                              }}
                              placeholder="e.g. WEEKLY PAYROLL"
                            />
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>DATE RANGE</label>
                            <input
                              type="text"
                              value={activeFile.dateRange || ''}
                              onChange={(e) => updateFileState(activeFile.id, { dateRange: e.target.value })}
                              style={{
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                outline: 'none'
                              }}
                              placeholder="e.g. MAY 22, 2026 TO MAY 28, 2026"
                            />
                          </div>
                        </div>

                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                          gap: '16px',
                          marginTop: '12px',
                          borderTop: '1px solid var(--border-color)',
                          paddingTop: '12px'
                        }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>DATE NOW</label>
                            <input
                              type="text"
                              value={activeFile.dateNow || ''}
                              onChange={(e) => updateFileState(activeFile.id, { dateNow: e.target.value })}
                              style={{
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                outline: 'none'
                              }}
                            />
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>TIME</label>
                            <input
                              type="text"
                              value={activeFile.timeNow || ''}
                              onChange={(e) => updateFileState(activeFile.id, { timeNow: e.target.value })}
                              style={{
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                outline: 'none'
                              }}
                            />
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            <label style={{ fontSize: '10px', fontWeight: 'bold', color: 'var(--text-secondary)' }}>LEADMAN</label>
                            <input
                              type="text"
                              value={activeFile.leadman || ''}
                              onChange={(e) => updateFileState(activeFile.id, { leadman: e.target.value })}
                              style={{
                                background: 'var(--bg-tertiary)',
                                border: '1px solid var(--border-color)',
                                color: 'var(--text-primary)',
                                fontSize: '12px',
                                padding: '8px 12px',
                                borderRadius: '6px',
                                outline: 'none'
                              }}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Grid Headers Metadata & Validation State */}
                      <div style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '16px',
                      }}>
                        <div>
                          <h3 style={{ fontSize: '15px', color: 'var(--text-primary)' }}>Spreadsheet Editor</h3>
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                            {activeFile.records.length} Employees found • Double-click cell to modify
                          </span>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          {/* Fullscreen Toggle */}
                          <button
                            onClick={() => setIsMaximized(!isMaximized)}
                            style={{
                              background: 'var(--bg-tertiary)',
                              border: '1px solid var(--border-color)',
                              color: 'var(--text-primary)',
                              fontSize: '12px',
                              fontWeight: '600',
                              padding: '6px 12px',
                              borderRadius: '8px',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                            title={isMaximized ? "Restore Split View" : "Expand to Fullscreen"}
                          >
                            {isMaximized ? (
                              <>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7" />
                                </svg>
                                Split View
                              </>
                            ) : (
                              <>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3" />
                                </svg>
                                Fullscreen
                              </>
                            )}
                          </button>

                          {/* Audit Verification Badge */}
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '6px 12px',
                            borderRadius: '8px',
                            fontSize: '12px',
                            fontWeight: '600',
                            border: '1px solid',
                            background: invalidCount > 0 ? 'var(--accent-error-glow)' : 'var(--accent-success-glow)',
                            borderColor: invalidCount > 0 ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)',
                            color: invalidCount > 0 ? 'var(--accent-error)' : 'var(--accent-success)'
                          }}>
                            {invalidCount > 0 ? (
                              <>
                                <span className="discrepancy-indicator" style={{ width: '8px', height: '8px', background: 'var(--accent-error)' }}></span>
                                {invalidCount} Discrepancies found! Adjust Net Pay.
                              </>
                            ) : (
                              <>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                                Audit passed! Deductions match Net Pay.
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 📊 Spreadsheet Grid table */}
                      <div className="spreadsheet-container">
                        <table className="sheet-table">
                          <thead>
                            <tr>
                              <th style={{ width: '40px', textAlign: 'center' }}>No.</th>
                              <th style={{ width: '80px' }}>ID No</th>
                              <th style={{ width: '180px' }}>Name</th>
                              <th style={{ width: '70px' }}>Job</th>
                              <th style={{ width: '60px' }}>Days</th>
                              <th>Total Salary</th>
                              <th>ETA's Loan</th>
                              <th>Uniform</th>
                              <th>Tools</th>
                              <th>Mila</th>
                              <th>Canteen</th>
                              <th>NET</th>
                              <th style={{ width: '40px' }}></th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeFile.records.map((record, index) => {
                              const expected = record.totalSalary - (
                                record.etasLoan + record.uniform + record.tools + record.mila + record.canteen
                              );
                              const discrepancy = Math.abs(expected - record.netSalary);

                              return (
                                <tr
                                  key={index}
                                  className={record.isValid ? 'row-valid' : 'row-invalid'}
                                  title={!record.isValid ? `Math check failed! Expected Net: ₱${expected.toFixed(2)} (Diff: ₱${discrepancy.toFixed(2)})` : 'Verified Record'}
                                  onClick={() => {
                                    activeRecordIndex = index;
                                  }}
                                >
                                  <td style={{ textAlign: 'center' }}>{record.rowNumber}</td>
                                  <td>
                                    <input
                                      type="text"
                                      className="cell-input"
                                      value={record.idNo || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('idNo', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="text"
                                      className="cell-input"
                                      value={record.employeeName}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('employeeName', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="text"
                                      className="cell-input"
                                      style={{ textAlign: 'center' }}
                                      value={record.job || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('job', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'center' }}
                                      value={record.days ?? ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('days', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'right' }}
                                      value={record.totalSalary || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('totalSalary', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'right' }}
                                      value={record.etasLoan || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('etasLoan', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'right' }}
                                      value={record.uniform || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('uniform', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'right' }}
                                      value={record.tools || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('tools', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'right' }}
                                      value={record.mila || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('mila', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{ textAlign: 'right' }}
                                      value={record.canteen || ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('canteen', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td>
                                    <input
                                      type="number"
                                      className="cell-input"
                                      style={{
                                        textAlign: 'right',
                                        fontWeight: 'bold',
                                        color: record.netSalary > 0 ? '#10b981' : record.netSalary < 0 ? '#ef4444' : 'inherit'
                                      }}
                                      value={record.netSalary ?? ''}
                                      onChange={(e) => {
                                        activeRecordIndex = index;
                                        handleCellChange('netSalary', e.target.value);
                                      }}
                                    />
                                  </td>
                                  <td style={{ textAlign: 'center' }}>
                                    <button
                                      onClick={() => deleteRow(index)}
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        color: 'var(--text-muted)',
                                        cursor: 'pointer',
                                      }}
                                      title="Delete Row"
                                    >
                                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
                                      </svg>
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}

                            {/* Column Totals Footer */}
                            <tr style={{ background: 'var(--bg-tertiary)', fontWeight: 'bold', borderTop: '2px solid var(--border-color)' }}>
                              <td></td>
                              <td></td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>TOTALS</td>
                              <td></td>
                              <td></td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>₱{getColumnTotal('totalSalary').toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>₱{getColumnTotal('etasLoan').toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>₱{getColumnTotal('uniform').toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>₱{getColumnTotal('tools').toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>₱{getColumnTotal('mila').toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                              <td style={{ textAlign: 'right', padding: '10px 12px' }}>₱{getColumnTotal('canteen').toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
                              <td style={{
                                textAlign: 'right',
                                padding: '10px 12px',
                                fontSize: '14px',
                                fontWeight: 'bold',
                                color: getColumnTotal('netSalary') > 0 ? '#10b981' : getColumnTotal('netSalary') < 0 ? '#ef4444' : 'var(--accent-cyan)'
                              }}>
                                ₱{getColumnTotal('netSalary').toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </td>
                              <td></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Spreadsheet Actions Bar */}
                      <div style={{
                        marginTop: '20px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}>
                        <button
                          onClick={addRow}
                          style={{
                            background: 'var(--bg-secondary)',
                            border: '1px solid var(--border-color)',
                            color: 'var(--text-primary)',
                            fontSize: '12px',
                            fontWeight: '600',
                            padding: '8px 16px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                          </svg>
                          Add Row
                        </button>

                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                          {saveMessage && (
                            <span style={{
                              fontSize: '12px',
                              color: saveMessage.type === 'success' ? 'var(--accent-success)' : 'var(--accent-error)',
                              fontWeight: '500',
                            }}>
                              {saveMessage.text}
                            </span>
                          )}

                          <button
                            onClick={handleSaveToDatabase}
                            disabled={saveLoading}
                            style={{
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--accent-cyan)',
                              color: 'var(--accent-cyan)',
                              fontSize: '13px',
                              fontWeight: '600',
                              padding: '10px 20px',
                              borderRadius: '8px',
                              cursor: saveLoading ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                            }}
                          >
                            {saveLoading ? 'Saving...' : 'Save to History'}
                          </button>

                          <button
                            onClick={handleExportToExcel}
                            disabled={exportLoading}
                            style={{
                              background: 'linear-gradient(135deg, #10b981, #059669)',
                              border: 'none',
                              color: 'white',
                              fontSize: '13px',
                              fontWeight: '700',
                              padding: '10px 20px',
                              borderRadius: '8px',
                              cursor: exportLoading ? 'not-allowed' : 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              boxShadow: '0 4px 12px rgba(16, 185, 129, 0.2)',
                            }}
                          >
                            {exportLoading ? (
                              'Exporting...'
                            ) : (
                              <>
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" />
                                </svg>
                                Export to Excel
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

              </div>

            </div>
          )}
        </main>

      </div>
    </div>
  );
}
