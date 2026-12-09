import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/endpoints';
import { Card, QueryState } from '../components/ui';
import { formatMoney } from '../utils/format';

export default function StudentsPage() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 300); return () => clearTimeout(t); }, [text]);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['students', search], queryFn: () => api.students(search), placeholderData: (previous) => previous,
  });

  return (
    <>
      <h1>Students</h1>
      <Card>
        <div className="search">
          <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by name or mobile number" aria-label="Search students" />
          {isFetching && <span className="muted">Searching…</span>}
        </div>
        <QueryState isLoading={isLoading} error={error} onRetry={() => void refetch()}>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Student</th><th>Mobile</th><th>Program</th><th className="num">Payable</th><th className="num">Paid</th><th className="num">Due</th></tr></thead>
              <tbody>
                {data?.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Student"><Link to={`/students/${s.id}`}>{s.name}</Link></td>
                    <td data-label="Mobile">{s.mobile}</td>
                    <td data-label="Program">{s.programName}</td>
                    <td data-label="Payable" className="num">{formatMoney(s.totalPayable)}</td>
                    <td data-label="Paid" className="num">{formatMoney(s.totalPaid)}</td>
                    <td data-label="Due" className={`num ${s.due > 0 ? 'due' : 'clear'}`}>{formatMoney(s.due)}</td>
                  </tr>
                ))}
                {data?.length === 0 && <tr><td colSpan={6} className="muted">{search ? 'No student matches your search.' : 'No students enrolled yet.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </QueryState>
      </Card>
    </>
  );
}
