import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { useBranch } from '../branch';
import { Alert, Card, Field, QueryState, Stat } from '../components/ui';
import { dhakaDate, formatDateTime, formatMoney } from '../utils/format';

export default function CollectionsPage() {
  const { branches, branch, setBranchId } = useBranch();
  const [date, setDate] = useState(dhakaDate());
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['collections', branch?.id, date], queryFn: () => api.collections(branch!.id, date), enabled: !!branch && valid,
  });

  return (
    <>
      <h1>Daily collection</h1>
      <Card>
        <div className="grid2">
          <Field label="Branch">
            <select value={branch?.id ?? ''} onChange={(e) => setBranchId(e.target.value)}>
              <option value="" disabled>Select a branch</option>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
          <Field label="Date (Bangladesh calendar day)" error={valid ? null : 'Choose a date.'}>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
      </Card>
      {!branch && <Alert kind="info">Select a branch to see its collection.</Alert>}
      {branch && valid && (
        <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
          {data && (
            <>
              <div className="stats">
                <Stat label="Payments received" value={formatMoney(data.totalReceived)} />
                <Stat label="Reversals" value={formatMoney(data.totalReversed)} tone={data.totalReversed > 0 ? 'bad' : undefined} />
                <Stat label="Net collection" value={formatMoney(data.netCollection)} tone={data.netCollection < 0 ? 'bad' : 'good'} />
              </div>
              <Card title={`Payments received (${data.payments.length})`}>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Receipt</th><th>Student</th><th>Received (BST)</th><th className="num">Amount</th><th>Status</th></tr></thead>
                    <tbody>
                      {data.payments.map((p) => (
                        <tr key={p.id} className={p.reversed ? 'struck' : ''}>
                          <td data-label="Receipt"><code>{p.receiptNumber}</code></td>
                          <td data-label="Student"><Link to={`/students/${p.studentId}`}>{p.studentName}</Link></td>
                          <td data-label="Received">{formatDateTime(p.receivedAt)}</td>
                          <td data-label="Amount" className="num">{formatMoney(p.amount)}</td>
                          <td data-label="Status">{p.reversed ? 'Reversed later' : 'OK'}</td>
                        </tr>
                      ))}
                      {data.payments.length === 0 && <tr><td colSpan={5} className="muted">No payments received on this day.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
              <Card title={`Reversals made on this day (${data.reversals.length})`}>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Receipt</th><th>Student</th><th>Reversed (BST)</th><th className="num">Amount</th><th>Reason</th></tr></thead>
                    <tbody>
                      {data.reversals.map((r) => (
                        <tr key={r.id}>
                          <td data-label="Receipt"><code>{r.receiptNumber}</code></td>
                          <td data-label="Student"><Link to={`/students/${r.studentId}`}>{r.studentName}</Link></td>
                          <td data-label="Reversed">{formatDateTime(r.reversedAt)}</td>
                          <td data-label="Amount" className="num">{formatMoney(r.amount)}</td>
                          <td data-label="Reason">{r.reason}</td>
                        </tr>
                      ))}
                      {data.reversals.length === 0 && <tr><td colSpan={5} className="muted">No reversals on this day.</td></tr>}
                    </tbody>
                  </table>
                </div>
                <p className="hint">A reversal is counted on the day it was made, under the branch that took the original payment. It never changes the report of the day the payment was received.</p>
              </Card>
            </>
          )}
        </QueryState>
      )}
    </>
  );
}
