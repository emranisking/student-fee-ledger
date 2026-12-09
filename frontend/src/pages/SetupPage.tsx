import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { errorMessage } from '../api/client';
import type { Course } from '../api/types';
import { Alert, Card, Field, QueryState } from '../components/ui';
import { formatMoney } from '../utils/format';

const WHOLE = /^\d+$/;

function BranchForm() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const { data: branches, isLoading, error, refetch } = useQuery({ queryKey: ['branches'], queryFn: api.branches });
  const create = useMutation({
    mutationFn: () => api.createBranch(name.trim()),
    onSuccess: () => { setName(''); void qc.invalidateQueries({ queryKey: ['branches'] }); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!create.isPending && name.trim()) create.mutate(); };

  return (
    <Card title="Branches">
      <form onSubmit={submit} className="row-form">
        <Field label="New branch name">
          <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="e.g. Dhaka - Mirpur" />
        </Field>
        <button className="btn primary" disabled={create.isPending || !name.trim()}>{create.isPending ? 'Saving…' : 'Create branch'}</button>
      </form>
      {create.isError && <Alert>{errorMessage(create.error)}</Alert>}
      {create.isSuccess && <Alert kind="success">Branch "{create.data.name}" created with receipt code {create.data.receiptCode}.</Alert>}
      <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Receipt code</th><th>Branch</th></tr></thead>
            <tbody>
              {branches?.map((b) => <tr key={b.id}><td data-label="Receipt code"><code>{b.receiptCode}</code></td><td data-label="Branch">{b.name}</td></tr>)}
              {branches?.length === 0 && <tr><td colSpan={2} className="muted">No branches yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="hint">The receipt code is the first 3 digits of every receipt number issued at that branch. It never changes.</p>
      </QueryState>
    </Card>
  );
}

interface Draft { name: string; fee: string }

function ProgramForm() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [courses, setCourses] = useState<Draft[]>([{ name: '', fee: '' }]);
  const [problem, setProblem] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => api.createProgram({
      name: name.trim(), description: description.trim() || undefined,
      courses: courses.map((c) => ({ name: c.name.trim(), fee: Number(c.fee) })),
    }),
    onSuccess: () => {
      setName(''); setDescription(''); setCourses([{ name: '', fee: '' }]);
      void qc.invalidateQueries({ queryKey: ['programs'] });
    },
  });

  const update = (i: number, patch: Partial<Draft>) => setCourses((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (create.isPending) return;
    create.reset();
    if (!name.trim()) return setProblem('Enter the program name.');
    for (const [i, c] of courses.entries()) {
      if (!c.name.trim()) return setProblem(`Enter a name for course ${i + 1}.`);
      if (!WHOLE.test(c.fee.trim())) return setProblem(`The fee for "${c.name.trim()}" must be a whole number of taka, for example 15000.`);
    }
    setProblem(null);
    create.mutate();
  };

  return (
    <Card title="Create a program">
      <form onSubmit={submit}>
        <div className="grid2">
          <Field label="Program name"><input value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Web Development - Spring 2027 Batch" /></Field>
          <Field label="Description (optional)"><input value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
        <h3>Courses</h3>
        {courses.map((c, i) => (
          <div className="course-row" key={i}>
            <Field label={i === 0 ? 'Course name' : ''}><input value={c.name} maxLength={200} onChange={(e) => update(i, { name: e.target.value })} placeholder="Frontend" aria-label={`Course ${i + 1} name`} /></Field>
            <Field label={i === 0 ? 'Fee (৳)' : ''}><input inputMode="numeric" value={c.fee} onChange={(e) => update(i, { fee: e.target.value })} placeholder="10000" aria-label={`Course ${i + 1} fee`} /></Field>
            <button type="button" className="btn small" disabled={courses.length === 1} onClick={() => setCourses((cs) => cs.filter((_, j) => j !== i))} aria-label={`Remove course ${i + 1}`}>Remove</button>
          </div>
        ))}
        <div className="actions">
          <button type="button" className="btn" onClick={() => setCourses((cs) => [...cs, { name: '', fee: '' }])}>+ Add course</button>
          <button className="btn primary" disabled={create.isPending}>{create.isPending ? 'Saving…' : 'Create program'}</button>
        </div>
      </form>
      {problem && <Alert>{problem}</Alert>}
      {create.isError && <Alert>{errorMessage(create.error)}</Alert>}
      {create.isSuccess && <Alert kind="success">Program "{create.data.name}" created with {create.data.courses.length} course(s).</Alert>}
    </Card>
  );
}

function FeeEditor({ course }: { course: Course }) {
  const qc = useQueryClient();
  const [value, setValue] = useState(String(course.fee));
  const [problem, setProblem] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.updateCourseFee(course.id, Number(value)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['programs'] }),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    if (!WHOLE.test(value.trim())) return setProblem('The fee must be a whole number of taka.');
    setProblem(null);
    save.mutate();
  };
  const unchanged = value.trim() === String(course.fee);
  return (
    <form onSubmit={submit} className="fee-edit">
      <input inputMode="numeric" value={value} onChange={(e) => { setValue(e.target.value); save.reset(); }} aria-label={`Fee for ${course.name}`} />
      <button className="btn small primary" disabled={save.isPending || unchanged}>{save.isPending ? 'Saving…' : 'Update'}</button>
      {save.isSuccess && unchanged && <span className="ok-text">Saved</span>}
      {(problem || save.isError) && <span className="field-error">{problem ?? errorMessage(save.error)}</span>}
    </form>
  );
}

function FeeList() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['programs'], queryFn: api.programs });
  return (
    <Card title="Programs and course fees">
      <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
        {data?.length === 0 && <p className="muted">No programs yet.</p>}
        {data?.map((p) => (
          <div key={p.id} className="program">
            <h3>{p.name}</h3>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Course</th><th className="num">Current fee</th><th>Change fee</th></tr></thead>
                <tbody>
                  {p.courses.map((c) => (
                    <tr key={c.id}>
                      <td data-label="Course">{c.name}</td>
                      <td data-label="Current fee" className="num">{formatMoney(c.fee)}</td>
                      <td data-label="Change fee"><FeeEditor key={c.fee} course={c} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
        <p className="hint">A new fee applies to future enrollments only. Students who already enrolled keep the fee they agreed to.</p>
      </QueryState>
    </Card>
  );
}

export default function SetupPage() {
  return (
    <>
      <h1>Setup (admin)</h1>
      <BranchForm />
      <ProgramForm />
      <FeeList />
    </>
  );
}
