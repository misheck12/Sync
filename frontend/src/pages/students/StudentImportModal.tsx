import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, RefreshCcw, Upload } from 'lucide-react';
import api from '../../utils/api';
import Modal from '../../components/ui/Modal';
import { Alert, Badge, Button } from '../../components/ui/DesignSystem';
import { useAppDialog } from '../../components/ui/AppDialogProvider';

import {
  analyseStudentSheet, csvCell, IMPORT_COLUMNS,
  type ImportClassOption, type ReviewResult, type RowStatus,
} from '../../utils/studentImport';

type Step = 'upload' | 'review' | 'done';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 2000;
const VISIBLE_ROWS = 100;
const ACCEPT = '.csv,.xlsx,.xls';

const plural = (count: number, word: string) => `${count.toLocaleString()} ${word}${count === 1 ? '' : 's'}`;

const downloadCsv = (filename: string, rows: string[][], neutraliseFormulas = false) => {
  const content = '\uFEFF' + rows.map(row => row.map(cell => csvCell(cell, neutraliseFormulas)).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const statusBadge: Record<RowStatus, { tone: 'success' | 'warning' | 'neutral' | 'error'; label: string }> = {
  ready: { tone: 'success', label: 'Ready' },
  warning: { tone: 'warning', label: 'Ready, check note' },
  skip: { tone: 'neutral', label: 'Will be skipped' },
  error: { tone: 'error', label: 'Needs fixing' },
};

export default function StudentImportModal({
  open, classes, existingAdmissionNumbers, onClose, onImported,
}: {
  open: boolean;
  classes: ImportClassOption[];
  existingAdmissionNumbers: string[];
  onClose: () => void;
  onImported: () => void;
}) {
  const { confirm } = useAppDialog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>('upload');
  const [fileName, setFileName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fileError, setFileError] = useState('');
  const [serverError, setServerError] = useState('');
  const [review, setReview] = useState<ReviewResult | null>(null);
  const [problemsOnly, setProblemsOnly] = useState(false);
  const [resultMessage, setResultMessage] = useState('');

  const reset = useCallback(() => {
    setStep('upload');
    setFileName('');
    setDragging(false);
    setParsing(false);
    setImporting(false);
    setFileError('');
    setServerError('');
    setReview(null);
    setProblemsOnly(false);
    setResultMessage('');
    if (inputRef.current) inputRef.current.value = '';
  }, []);

  useEffect(() => { if (open) reset(); }, [open, reset]);

  const counts = useMemo(() => {
    const rows = review?.rows ?? [];
    return {
      total: rows.length,
      importable: rows.filter(row => row.payload).length,
      errors: rows.filter(row => row.status === 'error').length,
      skipped: rows.filter(row => row.status === 'skip').length,
      warnings: rows.filter(row => row.status === 'warning').length,
    };
  }, [review]);

  const visibleRows = useMemo(() => {
    const rows = review?.rows ?? [];
    return (problemsOnly ? rows.filter(row => row.status !== 'ready') : rows).slice(0, VISIBLE_ROWS);
  }, [review, problemsOnly]);

  const handleFile = async (file: File) => {
    setFileError('');
    setServerError('');
    if (!/\.(csv|xlsx|xls)$/i.test(file.name)) {
      setFileError('Choose a CSV or Excel file (.csv, .xlsx or .xls).');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('This file is larger than 5 MB. Split it into smaller files and import them one at a time.');
      return;
    }

    setParsing(true);
    setFileName(file.name);
    try {
      // Loaded on demand so the Students page does not ship the spreadsheet parser up front.
      const XLSX = await import('xlsx');
      const workbook = /\.csv$/i.test(file.name)
        ? XLSX.read((await file.text()).replace(/^\uFEFF/, ''), { type: 'string', raw: true })
        // Dates stay as Excel serial numbers and are converted in UTC, avoiding timezone day shifts.
        : XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet || !sheet['!ref']) throw new Error('This file is empty.');
      const firstRowNumber = XLSX.utils.decode_range(sheet['!ref']).s.r + 1;
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '', blankrows: true });

      const result = analyseStudentSheet(matrix, firstRowNumber, classes, new Set(existingAdmissionNumbers));
      if (!result.rows.length) throw new Error('No student rows were found below the heading row.');
      if (result.rows.length > MAX_ROWS) {
        throw new Error(`This file has ${result.rows.length.toLocaleString()} students. Import at most ${MAX_ROWS.toLocaleString()} at a time.`);
      }
      setReview(result);
      setProblemsOnly(result.rows.some(row => row.status === 'error'));
      setStep('review');
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'This file could not be read. Check that it is a valid CSV or Excel file.');
      setFileName('');
    } finally {
      setParsing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const downloadTemplate = () => {
    const exampleClass = classes[0]?.name || 'Grade 1';
    downloadCsv('student_import_template.csv', [
      IMPORT_COLUMNS.map(column => column.key),
      IMPORT_COLUMNS.map(column => (column.key === 'className' ? exampleClass : column.example)),
    ]);
  };

  const downloadProblems = () => {
    if (!review) return;
    downloadCsv('student_import_problems.csv', [
      ['Row', 'Student', 'Status', 'Details'],
      ...review.rows
        .filter(row => row.status !== 'ready')
        .map(row => [String(row.rowNumber), row.name, statusBadge[row.status].label, [...row.errors, ...row.warnings].join(' ')]),
    ], true);
  };

  const runImport = async () => {
    if (!review) return;
    const sent = review.rows.filter(row => row.payload);
    if (!sent.length) return;
    setImporting(true);
    setServerError('');
    try {
      const response = await api.post('/students/bulk', sent.map(row => row.payload));
      const created = Number(response.data?.count ?? sent.length);
      const notCreated = sent.length - created;
      const parts = [`${plural(created, 'student')} imported${response.data?.term ? ` into ${response.data.term}` : ''}.`];
      if (notCreated > 0) parts.push(`${plural(notCreated, 'row')} were skipped because the admission number already exists.`);
      if (counts.skipped) parts.push(`${plural(counts.skipped, 'existing student')} were left unchanged.`);
      if (counts.errors) parts.push(`${plural(counts.errors, 'row')} with problems were not imported.`);
      if (review.newClasses.length) parts.push(`New classes created: ${review.newClasses.join(', ')}.`);
      setResultMessage(parts.join(' '));
      setStep('done');
      onImported();
    } catch (error: any) {
      const data = error?.response?.data;
      if (Array.isArray(data?.error)) {
        // Zod issues use [index in the sent array, field]; map them back to spreadsheet rows.
        const byIndex = new Map<number, string[]>();
        data.error.forEach((issue: any) => {
          const index = Number(issue?.path?.[0]);
          if (Number.isInteger(index)) byIndex.set(index, [...(byIndex.get(index) ?? []), `${issue.path?.[1] ?? 'Value'}: ${issue.message}`]);
        });
        setReview(current => current && {
          ...current,
          rows: current.rows.map(row => {
            const index = sent.indexOf(row);
            const issues = byIndex.get(index);
            return issues ? { ...row, status: 'error', errors: [...row.errors, ...issues], payload: null } : row;
          }),
        });
        setProblemsOnly(true);
        setServerError(`The server rejected ${plural(byIndex.size, 'row')}. Those rows are now marked as needing fixes; nothing was imported. Import again to add the remaining rows.`);
      } else if (!error?.response) {
        setServerError('Could not reach the server. Check your connection and try again. Nothing was imported.');
      } else {
        setServerError(data?.message || data?.details || (typeof data?.error === 'string' ? data.error : '') || 'The import failed. Nothing was imported.');
      }
    } finally {
      setImporting(false);
    }
  };

  const requestClose = async () => {
    if (importing) return;
    if (step === 'review' && counts.importable > 0 && !(await confirm({
      title: 'Cancel this import?',
      message: `${plural(counts.importable, 'student')} from ${fileName} have not been imported yet.`,
      confirmText: 'Cancel import',
      cancelText: 'Keep reviewing',
      destructive: true,
    }))) return;
    onClose();
  };

  const footer = step === 'upload' ? (
    <Button variant="outline" onClick={() => { void requestClose(); }}>Cancel</Button>
  ) : step === 'review' ? (<>
    <Button variant="outline" onClick={reset} disabled={importing}><RefreshCcw size={16} aria-hidden="true" />Choose another file</Button>
    <Button onClick={() => { void runImport(); }} loading={importing} disabled={!counts.importable}>
      {importing ? 'Importing…' : counts.importable ? `Import ${plural(counts.importable, 'student')}` : 'Nothing to import'}
    </Button>
  </>) : (<>
    <Button variant="outline" onClick={reset}>Import another file</Button>
    <Button onClick={onClose}>Done</Button>
  </>);

  return (
    <Modal
      open={open}
      onClose={() => { void requestClose(); }}
      title="Import students"
      description={step === 'upload'
        ? 'Add many students at once from a CSV or Excel file. You will review every row before anything is saved.'
        : step === 'review' ? `Reviewing ${fileName}` : undefined}
      className="max-w-4xl [&>footer]:sticky [&>footer]:bottom-0 [&>footer]:bg-[var(--surface)]"
      footer={footer}
    >
      {step === 'upload' && (
        <div className="space-y-5">
          {fileError && <Alert tone="error">{fileError}</Alert>}
          {classes.length === 0 && (
            <Alert tone="warning">No classes exist yet. Any class names in your file will be created during the import.</Alert>
          )}

          <div
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${dragging
              ? 'border-[var(--action-color)] bg-[var(--surface-muted)]'
              : 'border-[var(--border-color)]'}`}
          >
            <FileSpreadsheet size={40} className="mx-auto mb-3 text-[var(--text-tertiary)]" aria-hidden="true" />
            <p className="font-semibold">{parsing ? `Reading ${fileName}…` : 'Drag your file here'}</p>
            <p className="ds-helper mt-1">CSV, XLSX or XLS, up to 5 MB and {MAX_ROWS.toLocaleString()} students</p>
            <input ref={inputRef} id="student-import-file" type="file" accept={ACCEPT} className="sr-only"
              onChange={event => { const file = event.target.files?.[0]; if (file) void handleFile(file); }} />
            <Button className="mt-4" onClick={() => inputRef.current?.click()} loading={parsing}>
              <Upload size={16} aria-hidden="true" />Choose file
            </Button>
          </div>

          <div className="rounded-2xl border border-[var(--border-color)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] p-4">
              <div>
                <h3 className="text-base font-semibold">Columns in your file</h3>
                <p className="ds-helper">Put headings in the first row. Column order does not matter, and common names such as "Surname" or "DOB" are recognised.</p>
              </div>
              <Button variant="outline" onClick={downloadTemplate}><Download size={16} aria-hidden="true" />Download template</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="ds-table text-sm">
                <thead><tr><th scope="col">Column</th><th scope="col">Required</th><th scope="col">Format</th></tr></thead>
                <tbody>
                  {IMPORT_COLUMNS.map(column => (
                    <tr key={column.key}>
                      <td className="font-mono text-xs">{column.key}</td>
                      <td>{column.required ? 'Yes' : 'No'}</td>
                      <td className="ds-helper">{column.help}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {classes.length > 0 && (
              <div className="border-t border-[var(--border-color)] p-4">
                <p className="mb-2 text-sm font-semibold">Class names you can use</p>
                <div className="flex flex-wrap gap-2">
                  {classes.map(cls => <Badge key={cls.id}>{cls.name}</Badge>)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {step === 'review' && review && (
        <div className="space-y-4">
          {serverError && <Alert tone="error">{serverError}</Alert>}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: 'Rows found', value: counts.total, tone: 'text-[var(--text-primary)]' },
              { label: 'Ready to import', value: counts.importable, tone: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Need fixing', value: counts.errors, tone: 'text-red-600 dark:text-red-400' },
              { label: 'Already exist', value: counts.skipped, tone: 'text-[var(--text-secondary)]' },
            ].map(item => (
              <div key={item.label} className="rounded-xl border border-[var(--border-color)] p-3">
                <p className="ds-helper text-xs">{item.label}</p>
                <p className={`text-2xl font-bold ${item.tone}`}>{item.value.toLocaleString()}</p>
              </div>
            ))}
          </div>

          {counts.errors > 0 && (
            <Alert tone="warning">
              {plural(counts.errors, 'row')} {counts.errors === 1 ? 'needs' : 'need'} fixing and will not be imported.
              You can import the ready rows now, then fix the rest in your file and import it again.
            </Alert>
          )}
          {review.newClasses.length > 0 && (
            <Alert tone="info">
              These classes will be created: <strong>{review.newClasses.join(', ')}</strong>.
              If one is a misspelling of an existing class, fix it in your file first.
            </Alert>
          )}
          {review.ignoredColumns.length > 0 && (
            <p className="ds-helper">Ignored columns: {review.ignoredColumns.join(', ')}.</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="ds-choice" checked={problemsOnly}
                onChange={event => setProblemsOnly(event.target.checked)} />
              Show only rows that need attention
            </label>
            {(counts.errors + counts.skipped + counts.warnings) > 0 && (
              <Button variant="ghost" onClick={downloadProblems}><Download size={16} aria-hidden="true" />Download problem list</Button>
            )}
          </div>

          <div className="max-h-[45vh] overflow-auto rounded-xl border border-[var(--border-color)]">
            <table className="ds-table text-sm">
              <thead className="sticky top-0 bg-[var(--surface)]">
                <tr><th scope="col">Row</th><th scope="col">Student</th><th scope="col">Class</th><th scope="col">Status</th><th scope="col">Details</th></tr>
              </thead>
              <tbody>
                {visibleRows.map(row => (
                  <tr key={row.rowNumber}>
                    <td className="tabular-nums">{row.rowNumber}</td>
                    <td className="font-medium">{row.name}</td>
                    <td>{row.classLabel}</td>
                    <td><Badge tone={statusBadge[row.status].tone}>{statusBadge[row.status].label}</Badge></td>
                    <td className="min-w-64">
                      {[...row.errors, ...row.warnings].length
                        ? <ul className="space-y-1">{[...row.errors, ...row.warnings].map(message => <li key={message}>{message}</li>)}</ul>
                        : <span className="ds-helper">—</span>}
                    </td>
                  </tr>
                ))}
                {visibleRows.length === 0 && (
                  <tr><td colSpan={5} className="py-8 text-center ds-helper">Every row is ready to import.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {(problemsOnly ? counts.total - counts.importable + counts.warnings : counts.total) > VISIBLE_ROWS && (
            <p className="ds-helper">Showing the first {VISIBLE_ROWS} rows. Download the problem list to see every issue.</p>
          )}
        </div>
      )}

      {step === 'done' && (
        <div className="space-y-4 py-4 text-center">
          <CheckCircle2 size={48} className="mx-auto text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <p className="text-lg font-semibold">Import complete</p>
          <p className="ds-helper mx-auto max-w-xl" role="status">{resultMessage}</p>
        </div>
      )}
    </Modal>
  );
}
