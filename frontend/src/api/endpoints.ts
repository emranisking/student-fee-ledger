import { request } from './client';
import type {
  Branch, BranchDueReport, CollectionReport, Course, Program, Receipt, Reversal, StudentAccount, StudentSummary,
} from './types';

export const api = {
  branches: () => request<Branch[]>('GET', '/branches'),
  createBranch: (name: string) => request<Branch>('POST', '/branches', { body: { name } }),

  programs: () => request<Program[]>('GET', '/programs'),
  createProgram: (body: { name: string; description?: string; courses: { name: string; fee: number }[] }) =>
    request<Program>('POST', '/programs', { body }),
  updateCourseFee: (courseId: string, fee: number) =>
    request<Course>('PATCH', `/courses/${courseId}`, { body: { fee } }),

  students: (search: string) =>
    request<StudentSummary[]>('GET', `/students${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  student: (id: string) => request<StudentAccount>('GET', `/students/${id}`),
  enroll: (body: {
    name: string; mobile: string; programId: string; branchId: string; courseIds: string[]; discountPercent: number;
  }) => request<StudentAccount>('POST', '/students', { body }),

  receivePayment: (studentId: string, body: { branchId: string; amount: number; receivedAt?: string }, key: string) =>
    request<Receipt>('POST', `/students/${studentId}/payments`, { body, idempotencyKey: key }),
  reversePayment: (paymentId: string, reason: string) =>
    request<Reversal>('POST', `/payments/${paymentId}/reversal`, { body: { reason } }),

  collections: (branchId: string, date: string) =>
    request<CollectionReport>('GET', `/branches/${branchId}/collections?date=${date}`),
  dues: (branchId: string) => request<BranchDueReport>('GET', `/branches/${branchId}/dues`),
};
