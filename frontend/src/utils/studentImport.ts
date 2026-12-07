/**
 * Pure helpers for the student spreadsheet import. Kept dependency-free so they can be
 * unit tested with node --test (see tests/studentImport.test.mjs).
 */

export interface ImportClassOption { id: string; name: string }

export type ImportField =
  | 'firstName' | 'lastName' | 'admissionNumber' | 'dateOfBirth' | 'gender'
  | 'className' | 'classId' | 'guardianName' | 'guardianPhone' | 'guardianEmail' | 'address';

export type RowStatus = 'ready' | 'warning' | 'skip' | 'error';

export interface ParsedRow {
  rowNumber: number;
  name: string;
  classLabel: string;
  status: RowStatus;
  errors: string[];
  warnings: string[];
  payload: Record<string, string> | null;
}

export interface ReviewResult {
  rows: ParsedRow[];
  ignoredColumns: string[];
  newClasses: string[];
}

/** Column guide shown to staff and used for the downloadable template. */
export const IMPORT_COLUMNS: { key: ImportField; required: boolean; help: string; example: string }[] = [
  { key: 'firstName', required: true, help: 'At least 2 letters', example: 'Mary' },
  { key: 'lastName', required: true, help: 'At least 2 letters', example: 'Banda' },
  { key: 'dateOfBirth', required: true, help: 'YYYY-MM-DD or DD/MM/YYYY', example: '2015-03-14' },
  { key: 'gender', required: true, help: 'Male / Female (M / F also work)', example: 'Female' },
  { key: 'className', required: true, help: 'Must match a class name below', example: '' },
  { key: 'admissionNumber', required: false, help: 'Leave blank to assign automatically', example: '' },
  { key: 'guardianName', required: false, help: 'Parent or guardian', example: 'Peter Banda' },
  { key: 'guardianPhone', required: false, help: 'Include +260 for SMS', example: '+260 977 123456' },
  { key: 'guardianEmail', required: false, help: 'Creates a parent portal login', example: 'peter.banda@example.com' },
  { key: 'address', required: false, help: 'Home address', example: 'Plot 12, Kabulonga, Lusaka' },
];

/** Accept the header spellings schools commonly use in their own spreadsheets. */
const HEADER_ALIASES: Record<string, ImportField> = {
  firstname: 'firstName', first: 'firstName', givenname: 'firstName', forename: 'firstName',
  lastname: 'lastName', surname: 'lastName', familyname: 'lastName', last: 'lastName',
  admissionnumber: 'admissionNumber', admissionno: 'admissionNumber', admno: 'admissionNumber',
  studentnumber: 'admissionNumber', studentno: 'admissionNumber', studentid: 'admissionNumber',
  dateofbirth: 'dateOfBirth', dob: 'dateOfBirth', birthdate: 'dateOfBirth', birthday: 'dateOfBirth',
  gender: 'gender', sex: 'gender',
  classname: 'className', class: 'className', grade: 'className', form: 'className',
  classid: 'classId',
  guardianname: 'guardianName', guardian: 'guardianName', parentname: 'guardianName', parent: 'guardianName',
  guardianphone: 'guardianPhone', parentphone: 'guardianPhone', phone: 'guardianPhone',
  guardianmobile: 'guardianPhone', mobile: 'guardianPhone', phonenumber: 'guardianPhone',
  guardianemail: 'guardianEmail', parentemail: 'guardianEmail', email: 'guardianEmail',
  address: 'address', homeaddress: 'address', physicaladdress: 'address',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OPTIONAL_TEXT_FIELDS: ImportField[] = ['admissionNumber', 'guardianName', 'guardianPhone', 'guardianEmail', 'address'];

const normaliseHeader = (value: unknown) => String(value ?? '').toLowerCase().replace(/[^a-z]/g, '');
const normaliseName = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

const pad = (value: number) => String(value).padStart(2, '0');
export const formatYmd = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const buildDate = (year: number, month: number, day: number) => {
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? formatYmd(date) : null;
};

/** Returns YYYY-MM-DD, or null when the value is not a real calendar date. */
export const parseImportDate = (value: unknown): string | null => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : formatYmd(value);
  if (typeof value === 'number') {
    // Excel stores dates as serial day numbers; convert in UTC so the timezone cannot shift the day.
    if (!(value > 0 && value < 80000)) return null;
    const date = new Date(Math.round((value - 25569) * 86400000));
    return buildDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  const text = String(value ?? '').trim();
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) return buildDate(Number(match[1]), Number(match[2]), Number(match[3]));
  // Zambian schools write dates day-first, so 03/04/2015 is 3 April.
  match = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (match) return buildDate(Number(match[3]), Number(match[2]), Number(match[1]));
  return null;
};

export const parseImportGender = (value: string) => {
  const text = value.trim().toLowerCase();
  if (['m', 'male', 'boy'].includes(text)) return 'MALE';
  if (['f', 'female', 'girl'].includes(text)) return 'FEMALE';
  return null;
};

const cellText = (value: unknown) => (value instanceof Date ? formatYmd(value) : String(value ?? '').trim());

/** Quote a CSV cell; optionally neutralise values that a spreadsheet would run as a formula. */
export const csvCell = (value: string, neutraliseFormulas: boolean) => {
  const safe = neutraliseFormulas && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Validates every row of a sheet (first row = headings) against the rules the
 * POST /students/bulk endpoint enforces, and builds the payload for valid rows.
 * @param firstRowNumber 1-based spreadsheet row number of the heading row.
 */
export const analyseStudentSheet = (
  matrix: unknown[][],
  firstRowNumber: number,
  classes: ImportClassOption[],
  existingAdmissionNumbers: Set<string>,
  today: string = formatYmd(new Date()),
): ReviewResult => {
  const headerCells = matrix[0] ?? [];
  const columnFor = new Map<number, ImportField>();
  const ignoredColumns: string[] = [];
  headerCells.forEach((header, index) => {
    const field = HEADER_ALIASES[normaliseHeader(header)];
    if (field && ![...columnFor.values()].includes(field)) columnFor.set(index, field);
    else if (String(header ?? '').trim()) ignoredColumns.push(String(header).trim());
  });

  const mapped = new Set(columnFor.values());
  const missing = IMPORT_COLUMNS
    .filter(column => column.required && !(column.key === 'className'
      ? mapped.has('className') || mapped.has('classId')
      : mapped.has(column.key)))
    .map(column => column.key);
  if (missing.length) {
    throw new Error(`The first row must contain column headings. Missing: ${missing.join(', ')}. Download the template to see the expected layout.`);
  }

  const classByName = new Map(classes.map(cls => [normaliseName(cls.name), cls]));
  const classById = new Map(classes.map(cls => [cls.id, cls]));
  const seenAdmission = new Map<string, number>();
  const newClasses = new Map<string, string>();
  const rows: ParsedRow[] = [];

  matrix.slice(1).forEach((cells, offset) => {
    const rowNumber = firstRowNumber + offset + 1;
    const raw: Partial<Record<ImportField, unknown>> = {};
    columnFor.forEach((field, index) => { raw[field] = cells?.[index]; });
    const text = (field: ImportField) => cellText(raw[field]);
    if (Object.values(raw).every(value => cellText(value) === '')) return;

    const errors: string[] = [];
    const warnings: string[] = [];
    let skip = false;

    const firstName = text('firstName').replace(/\s+/g, ' ');
    const lastName = text('lastName').replace(/\s+/g, ' ');
    if (firstName.length < 2) errors.push('First name needs at least 2 letters.');
    if (lastName.length < 2) errors.push('Last name needs at least 2 letters.');

    const dob = parseImportDate(raw.dateOfBirth);
    if (!text('dateOfBirth')) errors.push('Date of birth is missing.');
    else if (!dob) errors.push(`Date of birth "${text('dateOfBirth')}" is not a valid date. Use YYYY-MM-DD or DD/MM/YYYY.`);
    else if (dob > today) errors.push('Date of birth is in the future.');

    const gender = parseImportGender(text('gender'));
    if (!text('gender')) errors.push('Gender is missing.');
    else if (!gender) errors.push(`Gender "${text('gender')}" is not recognised. Use Male or Female.`);

    let classId = '';
    let className = '';
    let classLabel = '';
    const idValue = text('classId');
    const nameValue = text('className');
    if (idValue) {
      const match = classById.get(idValue);
      if (match) { classId = match.id; classLabel = match.name; }
      else errors.push(`Class ID "${idValue}" does not match any class.`);
    } else if (nameValue) {
      const match = classByName.get(normaliseName(nameValue));
      if (match) { classId = match.id; classLabel = match.name; }
      else {
        // The API creates unknown classes, so warn rather than block. The first spelling wins,
        // so "Grade 3" and "grade 3" in one file become one class rather than two.
        const key = normaliseName(nameValue);
        if (!newClasses.has(key)) newClasses.set(key, nameValue.replace(/\s+/g, ' '));
        className = newClasses.get(key) as string;
        classLabel = className;
        warnings.push(`Class "${className}" does not exist and will be created.`);
      }
    } else {
      errors.push('Class is missing.');
    }

    const email = text('guardianEmail');
    if (email && !EMAIL_PATTERN.test(email)) errors.push(`Guardian email "${email}" is not valid.`);

    const admissionNumber = text('admissionNumber');
    if (admissionNumber) {
      const firstSeen = seenAdmission.get(admissionNumber);
      if (firstSeen) errors.push(`Admission number ${admissionNumber} is also used on row ${firstSeen}.`);
      else seenAdmission.set(admissionNumber, rowNumber);
      if (existingAdmissionNumbers.has(admissionNumber)) {
        // The API silently skips duplicates; say so up front.
        skip = true;
        warnings.push(`A student with admission number ${admissionNumber} already exists, so this row will be skipped.`);
      }
    }

    const payload: Record<string, string> = { firstName, lastName, dateOfBirth: dob || '', gender: gender || '' };
    if (classId) payload.classId = classId;
    else if (className) payload.className = className;
    OPTIONAL_TEXT_FIELDS.forEach(field => {
      const value = text(field);
      if (value) payload[field] = value;
    });

    rows.push({
      rowNumber,
      name: `${firstName} ${lastName}`.trim() || '(no name)',
      classLabel: classLabel || '—',
      status: errors.length ? 'error' : skip ? 'skip' : warnings.length ? 'warning' : 'ready',
      errors,
      warnings,
      payload: errors.length || skip ? null : payload,
    });
  });

  return { rows, ignoredColumns, newClasses: [...newClasses.values()] };
};
