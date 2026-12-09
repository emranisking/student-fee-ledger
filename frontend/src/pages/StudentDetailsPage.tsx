import { useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { ApiError, errorMessage } from '../api/client';
import type { Payment, Receipt } from '../api/types';
import { useBranch } from '../branch';
import { Alert, Card, Field, QueryState, Stat } from '../components/ui';
import { dhakaInputToIso, dhakaLocalInput, formatDateTime, formatMoney, isValidDhakaInput } from '../utils/format';
import { BreakdownTable } from './EnrollPage';

const newKey = () => crypto.randomUUID();

function ReceivePayment({ studentId, due, onDone }: { studentId: string; due: number; onDone: () => void }) {
  const { branch } = useBranch();
  const [amount, setAmount] = useState('');
  const [time, setTime] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  // Synchronous guard: state updates are asynchronous, so two very fast clicks could both pass a `pending` check.
  const busy = useRef(false);
  // One key per attempt. A retry after a lost response reuses it, so the server returns the first receipt instead of charging twice.
  const key = useRef(newKey());

  const edit = (apply: () => void) => { apply(); key.current = newKey(); setError(null); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    setReceipt(null);
    if (!branch) return setError('Select your branch at the top of the page first.');
    if (!/^\d+$/.test(amount.trim()) || Number(amount) < 1) return setError('Enter the payment amount as a whole number of taka, for example 5000.');
    if (Number(amount) > due) return setError(due === 0 ? 'This student has nothing left to pay.' : `The amount is more than the due amount of ${formatMoney(due)}.`);
    if (time && !isValidDhakaInput(time)) return setError('Enter a valid received time, or leave it empty to use the current time.');
    if (time && new Date(dhakaInputToIso(time)).getTime() > Date.now()) return setError('Received time cannot be in the future.');

    busy.current = true; setPending(true); setError(null);
    try {
      const result = await api.receivePayment(studentId,
        { branchId: branch.id, amount: Number(amount), receivedAt: time ? dhakaInputToIso(time) : undefined }, key.current);
      setReceipt(result); setAmount(''); setTime(''); key.current = newKey();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      // After a definite answer the next try is a new payment. After an uncertain one, keep the key so a retry is safe.
      if (err instanceof ApiError && !err.isUncertain) key.current = newKey();
      if (err instanceof ApiError && (err.status === 422 || err.status === 409)) onDone();
    } finally {
      busy.current = false; setPending(false);
    }
  };

  return (
    <Card title="Receive payment">
      <form onSubmit={(e) => void submit(e)} noValidate>
        <div className="grid2">
          <Field label="Amount (৳)" hint={`Current due: ${formatMoney(due)}`}>
            <input inputMode="numeric" value={amount} onChange={(e) => edit(() => setAmount(e.target.value))} autoComplete="off" />
          </Field>
          <Field label="Received time (optional, Bangladesh time)" hint="Leave empty to use the current time">
            <input type="datetime-local" value={time} max={dhakaLocalInput()} onChange={(e) => edit(() => setTime(e.target.value))} />
          </Field>
        </div>
        <p className="hint">Recorded at: <strong>{branch ? branch.name : 'no branch selected'}</strong></p>
        {error && <Alert>{error}</Alert>}
        <button className="btn primary" disabled={pending || !branch || due === 0}>{pending ? 'Processing…' : 'Receive Payment'}</button>
      </form>
      {receipt && (
        <Alert kind="success">
          Payment received. Receipt number <strong className="receipt">{receipt.receiptNumber}</strong> for {formatMoney(receipt.amount)}.
          Remaining due: {formatMoney(receipt.due)}.
        </Alert>
      )}
    </Card>
  );
}

function ReverseButton({ payment, onDone }: { payment: Payment; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    if (!reason.trim()) return setError('Please write the reason for this reversal.');
    busy.current = true; setPending(true); setError(null);
    try {
      await api.reversePayment(payment.id, reason.trim());
      setOpen(false); setReason('');
      onDone();
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError && err.status === 409) onDone(); // already reversed: show the latest state
    } finally {
      busy.current = false; setPending(false);
    }
  };

  if (payment.reversed) return <span className="badge">Reversed</span>;
  if (!open) return <button className="btn small danger" onClick={() => setOpen(true)}>Reverse</button>;
  return (
    <form className="reverse-form" onSubmit={(e) => void submit(e)}>
      <input autoFocus value={reason} maxLength={500} placeholder="Reason for reversal" aria-label={`Reason for reversing receipt ${payment.receiptNumber}`}
        onChange={(e) => { setReason(e.target.value); setError(null); }} />
      <button className="btn small danger" disabled={pending}>{pending ? 'Reversing…' : 'Confirm reversal'}</button>
      <button type="button" className="btn small" disabled={pending} onClick={() => { setOpen(false); setError(null); }}>Cancel</button>
      {error && <span className="field-error">{error}</span>}
    </form>
  );
}

export default function StudentDetailsPage() {
  const { studentId = '' } = useParams();
  const qc = useQueryClient();
  const { data: s, isLoading, error, refetch } = useQuery({ queryKey: ['student', studentId], queryFn: () => api.student(studentId) });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['student', studentId] });
    void qc.invalidateQueries({ queryKey: ['students'] });
  };

  return (
    <>
      <p><Link to="/students">← All students</Link></p>
      <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
        {s && (
          <>
            <h1>{s.name}</h1>
            <p className="muted">{s.mobile} · {s.programName} · enrolled at {s.branchName} on {formatDateTime(s.createdAt)} · discount {s.discountPercent}%</p>

            <div className="stats">
              <Stat label="Total payable" value={formatMoney(s.totalPayable)} />
              <Stat label="Total paid" value={formatMoney(s.totalPaid)} />
              <Stat label="Total due" value={formatMoney(s.due)} tone={s.due > 0 ? 'bad' : 'good'} />
            </div>

            <Card title="Course fees">
              <BreakdownTable
                rows={s.courses.map((c) => ({ id: c.courseId, name: c.courseName, fee: c.fee, discount: c.discount, payable: c.payable }))}
                totalFee={s.totalFee} totalDiscount={s.totalDiscount} totalPayable={s.totalPayable} />
              <p className="hint">These are the amounts agreed at enrollment. Later fee changes do not affect them.</p>
            </Card>

            <ReceivePayment studentId={s.id} due={s.due} onDone={refresh} />

            <Card title="Payments">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Receipt</th><th>Received (BST)</th><th>Branch</th><th className="num">Amount</th><th>Action</th></tr></thead>
                  <tbody>
                    {s.payments.map((p) => (
                      <tr key={p.id} className={p.reversed ? 'struck' : ''}>
                        <td data-label="Receipt"><code>{p.receiptNumber}</code></td>
                        <td data-label="Received">{formatDateTime(p.receivedAt)}</td>
                        <td data-label="Branch">{p.branchName}</td>
                        <td data-label="Amount" className="num">{formatMoney(p.amount)}</td>
                        <td data-label="Action"><ReverseButton payment={p} onDone={refresh} /></td>
                      </tr>
                    ))}
                    {s.payments.length === 0 && <tr><td colSpan={5} className="muted">No payments yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="Reversals">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Receipt</th><th>Reversed (BST)</th><th>Branch</th><th className="num">Amount</th><th>Reason</th></tr></thead>
                  <tbody>
                    {s.reversals.map((r) => (
                      <tr key={r.id}>
                        <td data-label="Receipt"><code>{r.receiptNumber}</code></td>
                        <td data-label="Reversed">{formatDateTime(r.reversedAt)}</td>
                        <td data-label="Branch">{r.branchName}</td>
                        <td data-label="Amount" className="num">{formatMoney(r.amount)}</td>
                        <td data-label="Reason">{r.reason}</td>
                      </tr>
                    ))}
                    {s.reversals.length === 0 && <tr><td colSpan={5} className="muted">No reversals.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="hint">Payments are never deleted. A reversed receipt number stays reserved and is never used again.</p>
            </Card>
          </>
        )}
      </QueryState>
    </>
  );
}
