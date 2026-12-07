import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import * as XLSX from 'xlsx';

async function loadHelper(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
}
const { analyseStudentSheet, parseImportDate, parseImportGender, csvCell } = await loadHelper('../src/utils/studentImport.ts');

const classes = [{ id: 'c1', name: 'Grade 1' }, { id: 'c2', name: 'Grade 2A' }];
const TODAY = '2026-06-01';

/** Parse exactly as StudentImportModal does in the browser. */
const csvMatrix = (text) => {
  const workbook = XLSX.read(text.replace(/^\uFEFF/, ''), { type: 'string', raw: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  return {
    matrix: XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '', blankrows: true }),
    firstRow: XLSX.utils.decode_range(sheet['!ref']).s.r + 1,
  };
};
const analyse = (text, existing = []) => {
  const { matrix, firstRow } = csvMatrix(text);
  return analyseStudentSheet(matrix, firstRow, classes, new Set(existing), TODAY);
};

test('Excel CSV with BOM, CRLF, quoted commas and header aliases is read correctly', () => {
  const csv = '\uFEFFSurname,First Name,DOB,Sex,Class,Address\r\n'
    + 'Banda,Mary,14/03/2015,F,grade 1,"Plot 12, Kabulonga"\r\n';
  const { rows, ignoredColumns } = analyse(csv);
  assert.deepEqual(ignoredColumns, []);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'ready');
  assert.equal(rows[0].rowNumber, 2);
  assert.deepEqual(rows[0].payload, {
    firstName: 'Mary', lastName: 'Banda', dateOfBirth: '2015-03-14', gender: 'FEMALE',
    classId: 'c1', address: 'Plot 12, Kabulonga',
  });
});

test('leading zeros in admission numbers survive CSV parsing', () => {
  const { rows } = analyse('firstName,lastName,dateOfBirth,gender,className,admissionNumber\nJohn,Phiri,2014-01-02,M,Grade 1,007\n');
  assert.equal(rows[0].payload.admissionNumber, '007');
});

test('row problems are reported per row with spreadsheet row numbers, and blank rows are ignored', () => {
  const csv = [
    'firstName,lastName,dateOfBirth,gender,className,guardianEmail',
    'A,Zulu,2014-01-02,M,Grade 1,',
    ',,,,,',
    'Ruth,Lungu,31/02/2014,X,,not-an-email',
    'Paul,Mwale,2030-01-01,Male,Grade 1,',
  ].join('\n');
  const { rows } = analyse(csv);
  assert.equal(rows.length, 3, 'blank row skipped');
  assert.deepEqual(rows.map(row => row.rowNumber), [2, 4, 5]);
  assert.ok(rows.every(row => row.status === 'error' && row.payload === null));
  assert.match(rows[0].errors.join(' '), /First name needs at least 2 letters/);
  const ruth = rows[1].errors.join(' ');
  assert.match(ruth, /"31\/02\/2014" is not a valid date/);
  assert.match(ruth, /Gender "X" is not recognised/);
  assert.match(ruth, /Class is missing/);
  assert.match(ruth, /Guardian email "not-an-email" is not valid/);
  assert.match(rows[2].errors.join(' '), /in the future/);
});

test('unknown classes are flagged as new, not rejected, and sent by name', () => {
  const { rows, newClasses } = analyse('firstName,lastName,dateOfBirth,gender,className\nGrace,Tembo,2015-05-05,F,Grade  3\nJoy,Tembo,2015-05-06,F,grade 3\n');
  assert.deepEqual(newClasses, ['Grade 3']);
  assert.equal(rows[0].status, 'warning');
  assert.equal(rows[0].payload.classId, undefined);
  // Both spellings must send the same name so the server creates one class, not two.
  assert.deepEqual(rows.map(row => row.payload.className), ['Grade 3', 'Grade 3']);
});

test('existing and repeated admission numbers are skipped or blocked', () => {
  const csv = [
    'firstName,lastName,dateOfBirth,gender,className,admissionNumber',
    'John,Mwamba,2014-01-01,M,Grade 1,2026-0001',
    'Jane,Mwamba,2014-01-01,F,Grade 1,2026-0099',
    'Jake,Mwamba,2014-01-01,M,Grade 1,2026-0099',
  ].join('\n');
  const { rows } = analyse(csv, ['2026-0001']);
  assert.equal(rows[0].status, 'skip');
  assert.equal(rows[0].payload, null);
  assert.equal(rows[1].status, 'ready');
  assert.equal(rows[2].status, 'error');
  assert.match(rows[2].errors[0], /also used on row 3/);
});

test('missing required headings stop the import with a clear message', () => {
  assert.throws(() => analyse('name,class\nMary Banda,Grade 1\n'), /Missing: firstName, lastName, dateOfBirth, gender/);
});

test('real XLSX workbooks: date cells and text cells both parse', () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['First name', 'Last name', 'Date of birth', 'Gender', 'Class'],
    ['Mary', 'Banda', new Date(Date.UTC(2015, 2, 14)), 'Female', 'Grade 2A'],
    ['John', 'Phiri', '2014-07-09', 'male', 'Grade 1'],
  ], { cellDates: false });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Students');
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  const read = XLSX.read(buffer, { type: 'array' });
  const ws = read.Sheets[read.SheetNames[0]];
  const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: true });
  const { rows } = analyseStudentSheet(matrix, 1, classes, new Set(), TODAY);
  assert.equal(rows[0].payload.dateOfBirth, '2015-03-14');
  assert.equal(rows[0].payload.classId, 'c2');
  assert.equal(rows[1].payload.dateOfBirth, '2014-07-09');
  assert.equal(rows[1].payload.gender, 'MALE');
});

test('date and gender helpers', () => {
  assert.equal(parseImportDate('2015-3-4'), '2015-03-04');
  assert.equal(parseImportDate('04/03/2015'), '2015-03-04', 'day-first');
  assert.equal(parseImportDate(42077), '2015-03-14', 'Excel serial');
  assert.equal(parseImportDate('2015-02-30'), null);
  assert.equal(parseImportDate('soon'), null);
  assert.equal(parseImportGender(' Girl '), 'FEMALE');
  assert.equal(parseImportGender('unknown'), null);
});

test('problem-list CSV cells neutralise formulas only when asked', () => {
  assert.equal(csvCell('=HYPERLINK("x")', true), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+260 977 123456', false), '+260 977 123456');
  assert.equal(csvCell('Plot 12, Kabulonga', false), '"Plot 12, Kabulonga"');
});
