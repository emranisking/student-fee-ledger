export interface Branch { id: string; name: string; receiptCode: string; createdAt: string }
export interface Course { id: string; programId: string; name: string; fee: number }
export interface Program { id: string; name: string; description: string | null; courses: Course[] }

export interface StudentSummary {
  id: string; name: string; mobile: string; programId: string; programName: string;
  branchId: string; branchName: string; totalPayable: number; totalPaid: number; due: number;
}
export interface StudentCourse { courseId: string; courseName: string; fee: number; discount: number; payable: number }
export interface Reversal {
  id: string; paymentId: string; receiptNumber: string; amount: number; reason: string; reversedAt: string;
  branchId: string; branchName: string; studentId: string; studentName: string;
}
export interface Payment {
  id: string; studentId: string; studentName: string; receiptNumber: string; branchId: string; branchName: string;
  amount: number; receivedAt: string; createdAt: string; reversed: boolean; reversal: Reversal | null;
}
export interface StudentAccount {
  id: string; name: string; mobile: string; programId: string; programName: string; branchId: string; branchName: string;
  discountPercent: number; totalFee: number; totalDiscount: number; totalPayable: number; totalPaid: number; due: number;
  createdAt: string; courses: StudentCourse[]; payments: Payment[]; reversals: Reversal[];
}
export interface Receipt {
  id: string; studentId: string; receiptNumber: string; branchId: string; amount: number;
  receivedAt: string; createdAt: string; due: number;
}
export interface CollectionReport {
  branchId: string; branchName: string; date: string; totalReceived: number; totalReversed: number;
  netCollection: number; payments: Payment[]; reversals: Reversal[];
}
export interface ProgramDue { programId: string; programName: string; studentCount: number; totalPayable: number; totalPaid: number; due: number }
export interface BranchDueReport { branchId: string; branchName: string; totalDue: number; programs: ProgramDue[] }
