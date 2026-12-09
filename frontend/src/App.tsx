import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { BranchProvider, useBranch } from './branch';
import { Alert } from './components/ui';
import { errorMessage } from './api/client';
import SetupPage from './pages/SetupPage';
import EnrollPage from './pages/EnrollPage';
import StudentsPage from './pages/StudentsPage';
import StudentDetailsPage from './pages/StudentDetailsPage';
import CollectionsPage from './pages/CollectionsPage';
import DuesPage from './pages/DuesPage';

function BranchPicker() {
  const { branches, branch, setBranchId, loading } = useBranch();
  return (
    <label className="branch-picker">
      <span>Branch</span>
      <select
        value={branch?.id ?? ''}
        disabled={loading}
        onChange={(e) => setBranchId(e.target.value)}
        aria-label="Select your branch"
      >
        <option value="" disabled>{loading ? 'Loading…' : branches.length ? 'Select your branch' : 'No branches yet'}</option>
        {branches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.receiptCode})</option>)}
      </select>
    </label>
  );
}

function Shell() {
  const { error, reload, branches, loading, branch } = useBranch();
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand"><span className="logo">৳</span><span>Student Fee Ledger</span></div>
          <BranchPicker />
        </div>
        <nav className="nav" aria-label="Main">
          <NavLink to="/students">Students</NavLink>
          <NavLink to="/enroll">Enrollment</NavLink>
          <NavLink to="/collections">Daily collection</NavLink>
          <NavLink to="/dues">Branch dues</NavLink>
          <NavLink to="/setup">Setup</NavLink>
        </nav>
      </header>
      <main className="content">
        {error ? (
          <Alert>
            <strong>Cannot load branches.</strong> {errorMessage(error)}{' '}
            <button className="btn small" onClick={reload}>Try again</button>
          </Alert>
        ) : !loading && branches.length === 0 ? (
          <Alert kind="info">No branches exist yet. Open <NavLink to="/setup">Setup</NavLink> and create the first branch.</Alert>
        ) : !loading && !branch ? (
          <Alert kind="info">Select your branch at the top of the page before receiving payments.</Alert>
        ) : null}
        <Routes>
          <Route path="/" element={<Navigate to="/students" replace />} />
          <Route path="/students" element={<StudentsPage />} />
          <Route path="/students/:studentId" element={<StudentDetailsPage />} />
          <Route path="/enroll" element={<EnrollPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/dues" element={<DuesPage />} />
          <Route path="/setup" element={<SetupPage />} />
          <Route path="*" element={<Alert kind="info">This page does not exist. Use the menu above.</Alert>} />
        </Routes>
      </main>
    </div>
  );
}

export default function App() {
  return <BranchProvider><Shell /></BranchProvider>;
}
