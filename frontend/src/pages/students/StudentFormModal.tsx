import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GraduationCap, UserRound, Users } from 'lucide-react';
import api from '../../utils/api';
import Modal from '../../components/ui/Modal';
import { Alert, Button, FormField, Input, Select, Textarea } from '../../components/ui/DesignSystem';
import { useAppDialog } from '../../components/ui/AppDialogProvider';

export interface StudentFormStudent {
  id: string;
  firstName: string;
  lastName: string;
  admissionNumber: string;
  dateOfBirth: string;
  gender: string;
  classId: string;
  branch?: { id: string; name: string };
  guardianName: string;
  guardianPhone: string;
  guardianEmail?: string;
  address?: string;
  status: string;
}

interface Option { id: string; name: string }

type FieldKey =
  | 'firstName' | 'lastName' | 'dateOfBirth' | 'gender' | 'classId' | 'branchId'
  | 'status' | 'guardianName' | 'guardianPhone' | 'guardianEmail' | 'address';

type FormValues = Record<FieldKey, string>;
type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_ORDER: FieldKey[] = [
  'firstName', 'lastName', 'dateOfBirth', 'gender', 'classId', 'branchId',
  'status', 'guardianName', 'guardianPhone', 'guardianEmail', 'address',
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9\s().-]{7,20}$/;

/** Fields rendered with a FormField hint, so aria-describedby only points at ids that exist. */
const HINTED_FIELDS = new Set<FieldKey>(['branchId', 'status', 'guardianPhone', 'guardianEmail']);

const fieldId = (key: FieldKey) => `student-${key}`;

const todayLocal = () => {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
};

const toDateInput = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().split('T')[0];
};

const emptyValues = (): FormValues => ({
  firstName: '', lastName: '', dateOfBirth: '', gender: '', classId: '', branchId: '',
  status: 'ACTIVE', guardianName: '', guardianPhone: '', guardianEmail: '', address: '',
});

const valuesFromStudent = (student: StudentFormStudent): FormValues => ({
  firstName: student.firstName || '',
  lastName: student.lastName || '',
  dateOfBirth: toDateInput(student.dateOfBirth),
  gender: student.gender || '',
  classId: student.classId || '',
  branchId: student.branch?.id || '',
  status: student.status || 'ACTIVE',
  guardianName: student.guardianName || '',
  guardianPhone: student.guardianPhone || '',
  guardianEmail: student.guardianEmail || '',
  address: student.address || '',
});

/** Mirrors the backend schema so staff see problems before submitting. */
const validate = (values: FormValues, initial: FormValues): FieldErrors => {
  const errors: FieldErrors = {};
  if (values.firstName.trim().length < 2) errors.firstName = 'Enter at least 2 characters.';
  if (values.lastName.trim().length < 2) errors.lastName = 'Enter at least 2 characters.';
  if (!values.dateOfBirth) errors.dateOfBirth = 'Enter the date of birth.';
  else if (values.dateOfBirth > todayLocal()) errors.dateOfBirth = 'Date of birth cannot be in the future.';
  if (!values.gender) errors.gender = 'Select a gender.';
  if (!values.classId) errors.classId = 'Select a class.';
  // The API accepts any phone text, so only check numbers typed in this session; legacy records still save.
  const phone = values.guardianPhone.trim();
  if (phone && phone !== initial.guardianPhone.trim() && !PHONE_PATTERN.test(phone)) errors.guardianPhone = 'Use digits only, for example +260 977 123456.';
  const email = values.guardianEmail.trim();
  if (email && !EMAIL_PATTERN.test(email)) errors.guardianEmail = 'Enter a valid email address.';
  return errors;
};

/** The API returns either a message string or a list of Zod issues. */
const parseServerError = (error: any): { message: string; fields: FieldErrors } => {
  const payload = error?.response?.data?.error ?? error?.response?.data?.message;
  const fields: FieldErrors = {};
  if (Array.isArray(payload)) {
    for (const issue of payload) {
      const key = Array.isArray(issue?.path) ? issue.path[0] : undefined;
      if (key && FIELD_ORDER.includes(key)) fields[key as FieldKey] = issue.message;
    }
    return { message: 'Some details need attention. Check the highlighted fields.', fields };
  }
  if (typeof payload === 'string' && payload.trim()) return { message: payload, fields };
  if (!error?.response) return { message: 'Could not reach the server. Check your connection and try again.', fields };
  return { message: 'The student could not be saved. Please try again.', fields };
};

const SectionHeading = ({ icon: Icon, title, description }: {
  icon: React.ElementType; title: string; description: string;
}) => (
  <div className="flex items-start gap-3 md:col-span-2">
    <span className="ds-badge-info flex h-9 w-9 shrink-0 items-center justify-center rounded-full">
      <Icon size={18} aria-hidden="true" />
    </span>
    <div className="min-w-0">
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="ds-helper">{description}</p>
    </div>
  </div>
);

export default function StudentFormModal({
  open, student, classes, branches, showBranch, onClose, onSaved,
}: {
  open: boolean;
  student: StudentFormStudent | null;
  classes: Option[];
  branches: Option[];
  showBranch: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { confirm, notify } = useAppDialog();
  const isEdit = Boolean(student);
  const [values, setValues] = useState<FormValues>(emptyValues);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const initialRef = useRef<FormValues>(emptyValues());
  const firstFieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const initial = student ? valuesFromStudent(student) : emptyValues();
    initialRef.current = initial;
    setValues(initial);
    setTouched({});
    setServerErrors({});
    setFormError('');
    setSavedNotice('');
    setSubmitAttempted(false);
    setSaving(false);
    // Modal focuses its close button first; move focus to the first field for faster entry.
    const frame = window.requestAnimationFrame(() => firstFieldRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open, student]);

  const clientErrors = useMemo(() => validate(values, initialRef.current), [values]);
  const isDirty = useMemo(
    () => FIELD_ORDER.some(key => values[key] !== initialRef.current[key]),
    [values],
  );

  const errorFor = (key: FieldKey) =>
    serverErrors[key] || ((touched[key] || submitAttempted) ? clientErrors[key] : undefined);

  const update = (key: FieldKey, value: string) => {
    setValues(current => ({ ...current, [key]: value }));
    if (serverErrors[key]) setServerErrors(current => ({ ...current, [key]: undefined }));
    if (savedNotice) setSavedNotice('');
  };

  const markTouched = (key: FieldKey) => setTouched(current => ({ ...current, [key]: true }));

  const fieldProps = (key: FieldKey) => {
    const error = errorFor(key);
    return {
      id: fieldId(key),
      name: key,
      value: values[key],
      onBlur: () => markTouched(key),
      'aria-invalid': error ? true : undefined,
      'aria-describedby': [
        HINTED_FIELDS.has(key) ? `${fieldId(key)}-hint` : '',
        error ? `${fieldId(key)}-error` : '',
      ].filter(Boolean).join(' ') || undefined,
    } as const;
  };

  const focusFirstInvalid = (errors: FieldErrors) => {
    const first = FIELD_ORDER.find(key => errors[key]);
    if (!first) return;
    const target = first === 'gender'
      ? document.querySelector<HTMLInputElement>(`input[name="gender"]`)
      : document.getElementById(fieldId(first));
    target?.focus();
  };

  const requestClose = async () => {
    if (saving) return;
    if (isDirty && !(await confirm({
      title: 'Discard changes?',
      message: 'The details you entered for this student have not been saved.',
      confirmText: 'Discard',
      cancelText: 'Keep editing',
      destructive: true,
    }))) return;
    onClose();
  };

  const buildPayload = () => {
    const trimmed = Object.fromEntries(
      FIELD_ORDER.map(key => [key, values[key].trim()]),
    ) as FormValues;
    const { status, ...rest } = trimmed;
    return isEdit ? { ...rest, status } : rest;
  };

  const save = async (addAnother: boolean) => {
    setSubmitAttempted(true);
    setFormError('');
    setSavedNotice('');
    if (Object.keys(clientErrors).length) {
      setFormError('Some details need attention. Check the highlighted fields.');
      focusFirstInvalid(clientErrors);
      return;
    }

    setSaving(true);
    try {
      const payload = buildPayload();
      if (student) await api.put(`/students/${student.id}`, payload);
      else await api.post('/students', payload);

      const name = `${values.firstName.trim()} ${values.lastName.trim()}`;
      onSaved();

      if (addAnother) {
        // Keep class and branch so a whole class can be entered quickly.
        const next = { ...emptyValues(), classId: values.classId, branchId: values.branchId };
        initialRef.current = next;
        setValues(next);
        setTouched({});
        setSubmitAttempted(false);
        setSavedNotice(`${name} was added. Enter the next student.`);
        window.requestAnimationFrame(() => firstFieldRef.current?.focus());
      } else {
        notify(isEdit ? `${name} was updated.` : `${name} was added.`, 'success');
        onClose();
      }
    } catch (error) {
      const { message, fields } = parseServerError(error);
      setServerErrors(fields);
      setFormError(message);
      focusFirstInvalid(fields);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void save(false);
  };

  const noClasses = classes.length === 0;

  return (
    <Modal
      open={open}
      onClose={() => { void requestClose(); }}
      title={isEdit ? 'Edit student' : 'Add a student'}
      description={isEdit
        ? `Update details for admission number ${student?.admissionNumber}.`
        : 'Fields marked required must be filled in. You can add guardian details now or later.'}
      className="max-w-3xl [&>footer]:sticky [&>footer]:bottom-0 [&>footer]:bg-[var(--surface)]"
      footer={<>
        <Button variant="outline" onClick={() => { void requestClose(); }} disabled={saving}>Cancel</Button>
        {!isEdit && (
          <Button variant="secondary" onClick={() => { void save(true); }} disabled={saving || noClasses}>
            Save and add another
          </Button>
        )}
        <Button type="submit" form="student-form" loading={saving} disabled={noClasses}>
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add student'}
        </Button>
      </>}
    >
      <form id="student-form" onSubmit={handleSubmit} noValidate className="space-y-6">
        {formError && <Alert tone="error">{formError}</Alert>}
        {savedNotice && <Alert tone="success">{savedNotice}</Alert>}
        {noClasses && (
          <Alert tone="warning">
            No classes exist yet. Create a class first, then come back to add students.
          </Alert>
        )}

        <fieldset className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2" disabled={saving}>
          <legend className="sr-only">Student details</legend>
          <SectionHeading icon={UserRound} title="Student details" description="Use the name exactly as it should appear on report cards." />

          <FormField label="First name" htmlFor={fieldId('firstName')} required error={errorFor('firstName')}>
            <Input {...fieldProps('firstName')} ref={firstFieldRef} required autoComplete="off"
              onChange={event => update('firstName', event.target.value)} />
          </FormField>

          <FormField label="Last name" htmlFor={fieldId('lastName')} required error={errorFor('lastName')}>
            <Input {...fieldProps('lastName')} required autoComplete="off"
              onChange={event => update('lastName', event.target.value)} />
          </FormField>

          <FormField label="Date of birth" htmlFor={fieldId('dateOfBirth')} required error={errorFor('dateOfBirth')}>
            <Input {...fieldProps('dateOfBirth')} type="date" required max={todayLocal()}
              onChange={event => update('dateOfBirth', event.target.value)} />
          </FormField>

          <div className="ds-field">
            <span id="student-gender-label" className="ds-label">Gender<span> (required)</span></span>
            <div role="radiogroup" aria-labelledby="student-gender-label" aria-required="true"
              aria-invalid={errorFor('gender') ? true : undefined}
              aria-describedby={errorFor('gender') ? `${fieldId('gender')}-error` : undefined}
              className="grid grid-cols-2 gap-2">
              {[{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }].map(option => {
                const checked = values.gender === option.value;
                return (
                  <label key={option.value}
                    className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${checked
                      ? 'border-[var(--action-color)] bg-[var(--surface-muted)]'
                      : errorFor('gender') ? 'border-[var(--error-color)]' : 'border-[var(--border-color)]'}`}>
                    <input type="radio" name="gender" value={option.value} checked={checked} className="ds-choice"
                      onChange={() => { update('gender', option.value); markTouched('gender'); }} />
                    {option.label}
                  </label>
                );
              })}
            </div>
            {errorFor('gender') && <p id={`${fieldId('gender')}-error`} className="ds-field-error" role="alert">{errorFor('gender')}</p>}
          </div>

          {isEdit ? (
            <FormField label="Admission number" htmlFor="student-admissionNumber" hint="Admission numbers cannot be changed.">
              <Input id="student-admissionNumber" value={student?.admissionNumber || ''} readOnly disabled />
            </FormField>
          ) : (
            <div className="md:col-span-2">
              <p className="ds-helper">An admission number is assigned automatically when you save.</p>
            </div>
          )}
        </fieldset>

        <fieldset className="grid min-w-0 grid-cols-1 gap-4 border-t border-[var(--border-color)] pt-6 md:grid-cols-2" disabled={saving}>
          <legend className="sr-only">Enrolment</legend>
          <SectionHeading icon={GraduationCap} title="Enrolment" description="Choose where the student will study." />

          <FormField label="Class" htmlFor={fieldId('classId')} required error={errorFor('classId')}>
            <Select {...fieldProps('classId')} required disabled={noClasses}
              onChange={event => { update('classId', event.target.value); markTouched('classId'); }}>
              <option value="">{noClasses ? 'No classes available' : 'Select a class'}</option>
              {classes.map(cls => <option key={cls.id} value={cls.id}>{cls.name}</option>)}
            </Select>
          </FormField>

          {showBranch && (
            <FormField label="Branch" htmlFor={fieldId('branchId')} error={errorFor('branchId')}
              hint="Leave blank to use the class's branch.">
              <Select {...fieldProps('branchId')} onChange={event => update('branchId', event.target.value)}>
                <option value="">Use default branch</option>
                {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </Select>
            </FormField>
          )}

          {isEdit && (
            <FormField label="Status" htmlFor={fieldId('status')} error={errorFor('status')}
              hint="Only active students are billed and appear in class registers.">
              <Select {...fieldProps('status')} onChange={event => update('status', event.target.value)}>
                <option value="ACTIVE">Active</option>
                <option value="TRANSFERRED">Transferred</option>
                <option value="GRADUATED">Graduated</option>
                <option value="DROPPED_OUT">Dropped out</option>
              </Select>
            </FormField>
          )}
        </fieldset>

        <fieldset className="grid min-w-0 grid-cols-1 gap-4 border-t border-[var(--border-color)] pt-6 md:grid-cols-2" disabled={saving}>
          <legend className="sr-only">Guardian and contact</legend>
          <SectionHeading icon={Users} title="Guardian and contact" description="Used for fee reminders, SMS alerts and the parent portal." />

          <FormField label="Guardian name" htmlFor={fieldId('guardianName')} error={errorFor('guardianName')}>
            <Input {...fieldProps('guardianName')} autoComplete="off"
              onChange={event => update('guardianName', event.target.value)} />
          </FormField>

          <FormField label="Guardian phone" htmlFor={fieldId('guardianPhone')} error={errorFor('guardianPhone')}
            hint="Include the country code for SMS, for example +260.">
            <Input {...fieldProps('guardianPhone')} type="tel" inputMode="tel" autoComplete="off" placeholder="+260 977 123456"
              onChange={event => update('guardianPhone', event.target.value)} />
          </FormField>

          <FormField label="Guardian email" htmlFor={fieldId('guardianEmail')} error={errorFor('guardianEmail')}
            hint="Adding an email creates a parent portal login for this guardian.">
            <Input {...fieldProps('guardianEmail')} type="email" inputMode="email" autoComplete="off" placeholder="parent@example.com"
              onChange={event => update('guardianEmail', event.target.value)} />
          </FormField>

          <div className="md:col-span-2">
            <FormField label="Home address" htmlFor={fieldId('address')} error={errorFor('address')}>
              <Textarea {...fieldProps('address')} rows={2}
                onChange={event => update('address', event.target.value)} />
            </FormField>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
