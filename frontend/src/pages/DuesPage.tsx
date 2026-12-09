import { useQuery } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { useBranch } from '../branch';
import { Alert, Card, QueryState, Stat } from '../components/ui';
import { formatMoney } from '../utils/format';

export default function DuesPage() {
  const { branch } = useBranch();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['dues', branch?.id], queryFn: () => api.dues(branch!.id), enabled: !!branch });
  return (
    <>
      <h1>Branch dues</h1>
      <p className="muted">Total due of all students enrolled at the selected branch, grouped by program.</p>
      {!branch && <Alert kind="info">Select a branch at the top of the page.</Alert>}
      {branch && (
        <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
          {data && (
            <>
              <div className="stats"><Stat label={`Total due · ${data.branchName}`} value={formatMoney(data.totalDue)} tone={data.totalDue > 0 ? 'bad' : 'good'} /></div>
              <Card>
                <div className="table-wrap">
                  <table>
                    <thead><tr><th>Program</th><th className="num">Students</th><th className="num">Payable</th><th className="num">Paid</th><th className="num">Due</th></tr></thead>
                    <tbody>
                      {data.programs.map((p) => (
                        <tr key={p.programId}>
                          <td data-label="Program">{p.programName}</td><td data-label="Students" className="num">{p.studentCount}</td>
                          <td data-label="Payable" className="num">{formatMoney(p.totalPayable)}</td><td data-label="Paid" className="num">{formatMoney(p.totalPaid)}</td>
                          <td data-label="Due" className="num due">{formatMoney(p.due)}</td>
                        </tr>
                      ))}
                      {data.programs.length === 0 && <tr><td colSpan={5} className="muted">No students enrolled at this branch.</td></tr>}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </QueryState>
      )}
    </>
  );
}
