'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { doc, getDoc, onSnapshot, serverTimestamp, updateDoc, deleteField } from 'firebase/firestore';
import { useAuth } from '@/lib/auth-context';
import { useTranslation } from '@/lib/i18n-context';
import { db, fetchStaff, type Staff } from '@/lib/firebase';
import {
    addEmployee,
    canAccessHrModule,
    deleteEmployee,
    getHrInstitutionId,
    hrCanManageEmployees,
    subscribeEmployees,
    updateEmployee,
    verifyEmployeeKyc,
} from '@/lib/hr-employees';
import {
    hrCanAuditAndApprovePayroll,
    hrCanMarkPayrollPaid,
    hrCanSubmitPayrollToAccountant,
    hrIsFullAccess,
    getHrWorkforceLabelKey,
    getHrInstitutionRole,
} from '@/lib/hr-rbac';
import { subscribeDepartments, addDepartment, updateDepartment, deleteDepartment } from '@/lib/hr-departments';
import {
    subscribePayrollRuns,
    createPayrollRunDraft,
    updatePayrollRunLines,
    setPayrollRunStatus,
    accountantApproveRun,
    markPayrollRunPaid,
    fiscalSnapshotFromRun,
} from '@/lib/hr-payroll-runs';
import {
    subscribePayrollSettings,
    savePayrollSettings,
    DEFAULT_HR_PAYROLL_FISCAL,
} from '@/lib/hr-payroll-settings';
import { buildPayrollDeductionSuggestions } from '@/lib/hr-payroll-suggestions';
import { getHrModuleFeatureFlags } from '@/lib/hr-subscription';
import {
    subscribeLeaveRequests,
    createLeaveRequest,
    approveLeaveRequest,
    rejectLeaveRequest,
} from '@/lib/hr-leaves';
import {
    subscribePendingProfileRequestsForInstitution,
    approveEmployeeProfileRequest,
    rejectEmployeeProfileRequest,
} from '@/lib/hr-employee-portal';
import {
    subscribeEmployeeLoans,
    createEmployeeLoan,
    setEmployeeLoanSuspended,
} from '@/lib/hr-employee-loans';
import { computePayrollLineDetail, payrollParamsFromRun, sumNetPay } from '@/lib/hr-payroll-compute';
import type { LineVariableInput } from '@/lib/hr-payroll-compute';
import {
    subscribeSalaryAdvances,
    requestSalaryAdvance,
    accountantValidateAdvance,
    markAdvanceDisbursed,
} from '@/lib/hr-advances';
import { subscribeAttendanceMonth, recordAttendance, countAbsencesInRange } from '@/lib/hr-attendance';
import { printHrPayslip } from '@/lib/hr-payslip-print';
import { buildMfInstitutionBranding, brandingProfileForMicrofinanceStaff } from '@/lib/microfinance-print';
import type {
    HrEmployee,
    HrDepartment,
    HrPayrollRun,
    HrSalaryAdvance,
    HrAttendanceRecord,
    HrLeaveRequest,
    HrEmployeeLoan,
    HrEmployeeProfileRequest,
} from '@/lib/hr-types';
import {
    Users,
    Plus,
    Loader2,
    Trash2,
    Pencil,
    LayoutDashboard,
    Wallet,
    Building2,
    CalendarDays,
    Shield,
    FileText,
    CheckCircle2,
    XCircle,
    Banknote,
    Plane,
    Landmark,
    Settings,
    UserCog,
    Download,
    Activity,
} from 'lucide-react';
import { PayrollPaymentExport } from '@/components/dashboard/hr/PayrollPaymentExport';
import { HrOwnerIntelligence } from '@/components/dashboard/hr/HrOwnerIntelligence';
import { HrPilotagePayrollChart } from '@/components/dashboard/hr/HrPilotagePayrollChart';
import { HrPilotageOwnerAlerts } from '@/components/dashboard/hr/HrPilotageOwnerAlerts';
import { subscribeHrAuditLogs } from '@/lib/hr-audit-log';
import type { HrAuditLogEntry } from '@/lib/hr-audit-types';

type Tab =
    | 'pilotage'
    | 'staff'
    | 'payroll_cycle'
    | 'payroll_exports'
    | 'advances'
    | 'leaves'
    | 'employee_loans'
    | 'departments'
    | 'attendance'
    | 'fiscal_params'
    | 'hr_direction'
    | 'access'
    | 'profile_requests';

const emptyForm: Omit<HrEmployee, 'id' | 'institutionId' | 'createdAt' | 'updatedAt'> = {
    fullName: '',
    email: '',
    phone: '',
    gender: '',
    jobRole: '',
    employmentStatus: 'pending_kyc',
    kycStatus: 'pending',
    baseSalaryMonthly: 0,
    employeeNumber: '',
    department: '',
    departmentId: '',
    hireDate: '',
    contractEndDate: '',
    address: '',
    mobileMoneyNumber: '',
    iban: '',
    swiftBic: '',
};

export default function HrModule() {
    const { profile, user, loading: authLoading } = useAuth();
    const { t } = useTranslation();
    const router = useRouter();
    const sp = useSearchParams();
    const tab = (sp.get('tab') as Tab) || 'pilotage';

    const institutionId = getHrInstitutionId(profile ?? undefined);
    const hrFlags = useMemo(() => getHrModuleFeatureFlags(profile ?? undefined), [profile]);
    const allowed = canAccessHrModule(profile ?? undefined);
    const canHr = hrCanManageEmployees(profile ?? undefined);
    const canAcct = hrCanAuditAndApprovePayroll(profile ?? undefined);
    const canSubmitHr = hrCanSubmitPayrollToAccountant(profile ?? undefined);
    const canPay = hrCanMarkPayrollPaid(profile ?? undefined);
    const canExportPayroll = canHr || canAcct;
    /** Congés : le comptable consulte en lecture seule (pas de création / approbation). */
    const canViewLeavesTab = hrFlags.leaves && (canHr || canAcct);
    const leavesAsAccountantReadOnly = Boolean(canAcct && !canHr);
    const owner = hrIsFullAccess(profile ?? undefined);
    const workforceKey = getHrWorkforceLabelKey(profile ?? undefined);

    const [employees, setEmployees] = useState<HrEmployee[]>([]);
    const [departments, setDepartments] = useState<HrDepartment[]>([]);
    const [runs, setRuns] = useState<HrPayrollRun[]>([]);
    const [advances, setAdvances] = useState<HrSalaryAdvance[]>([]);
    const [leaveRequests, setLeaveRequests] = useState<HrLeaveRequest[]>([]);
    const [employeeLoans, setEmployeeLoans] = useState<HrEmployeeLoan[]>([]);
    const [attendance, setAttendance] = useState<HrAttendanceRecord[]>([]);
    const [staffList, setStaffList] = useState<Staff[]>([]);
    const [staffHrRoles, setStaffHrRoles] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(true);
    const [err, setErr] = useState<string | null>(null);
    const [absentKpi, setAbsentKpi] = useState({ absent: 0, totalRecords: 0 });
    const [institutionMerchant, setInstitutionMerchant] = useState<Record<string, unknown> | null>(null);
    const [ownerAuditLogs, setOwnerAuditLogs] = useState<HrAuditLogEntry[]>([]);
    const [ownerAuditErr, setOwnerAuditErr] = useState<string | null>(null);

    const [modalOpen, setModalOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [form, setForm] = useState(emptyForm);
    const [saving, setSaving] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [salaryChangeNote, setSalaryChangeNote] = useState('');
    const salaryBaselineRef = useRef<number | null>(null);

    const [deptModal, setDeptModal] = useState(false);
    const [deptName, setDeptName] = useState('');
    const [editDept, setEditDept] = useState<HrDepartment | null>(null);

    const [period, setPeriod] = useState(() => new Date().toISOString().slice(0, 7));
    const [advForm, setAdvForm] = useState({ employeeId: '', amount: '', reason: '' });
    const [attForm, setAttForm] = useState({
        employeeId: '',
        date: new Date().toISOString().slice(0, 10),
        status: 'present' as HrAttendanceRecord['status'],
    });
    const [leaveForm, setLeaveForm] = useState({
        employeeId: '',
        leaveType: 'annual' as HrLeaveRequest['leaveType'],
        startDate: new Date().toISOString().slice(0, 10),
        endDate: new Date().toISOString().slice(0, 10),
        note: '',
    });
    const [loanForm, setLoanForm] = useState({
        employeeId: '',
        principal: '',
        annualRatePercent: '12',
        durationMonths: '12',
        startPeriod: new Date().toISOString().slice(0, 7),
    });
    const [fiscalForm, setFiscalForm] = useState({
        taxRateIpr: '0',
        socialRateEmployee: '0',
        socialRateEmployer: '0',
        cnssMaxContributableMonthly: '',
    });
    const [fiscalSaving, setFiscalSaving] = useState(false);
    const [profileChangeReqs, setProfileChangeReqs] = useState<HrEmployeeProfileRequest[]>([]);

    const setTab = useCallback((k: Tab) => router.replace(`/dashboard/hr?tab=${k}`), [router]);

    useEffect(() => {
        if (authLoading || !allowed || !institutionId) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const u1 = subscribeEmployees(institutionId, setEmployees, (e) => setErr(e.message));
        const u2 = subscribeDepartments(institutionId, setDepartments, (e) => setErr(e.message));
        const u3 = subscribePayrollRuns(institutionId, setRuns, (e) => setErr(e.message));
        const u4 = subscribeSalaryAdvances(institutionId, setAdvances, (e) => setErr(e.message));
        const u5 = subscribeAttendanceMonth(institutionId, period.slice(0, 7), setAttendance, (e) => setErr(e.message));
        const u6 = canViewLeavesTab
            ? subscribeLeaveRequests(institutionId, setLeaveRequests, (e) => setErr(e.message))
            : () => {};
        const u7 = hrFlags.employeeLoans
            ? subscribeEmployeeLoans(institutionId, setEmployeeLoans, (e) => setErr(e.message))
            : () => {};
        return () => {
            u1();
            u2();
            u3();
            u4();
            u5();
            u6();
            u7();
        };
    }, [authLoading, allowed, institutionId, period, canViewLeavesTab, hrFlags.employeeLoans]);

    useEffect(() => {
        if (!institutionId || !canHr || authLoading || !allowed) return;
        const u = subscribePendingProfileRequestsForInstitution(
            institutionId,
            setProfileChangeReqs,
            (e) => setErr(e.message)
        );
        return () => u();
    }, [institutionId, canHr, authLoading, allowed]);

    useEffect(() => {
        if (!owner || !institutionId || authLoading) return;
        (async () => {
            try {
                const list = await fetchStaff(institutionId);
                setStaffList(list);
                const roles: Record<string, string> = {};
                await Promise.all(
                    list.map(async (s) => {
                        const snap = await getDoc(doc(db, 'users', s.id));
                        const d = snap.data();
                        if (d?.hrInstitutionRole) roles[s.id] = d.hrInstitutionRole;
                    })
                );
                setStaffHrRoles(roles);
            } catch {
                /* ignore */
            }
        })();
    }, [owner, institutionId, authLoading]);

    useEffect(() => {
        if (!institutionId) return;
        const [y, m] = period.split('-').map(Number);
        const last = new Date(y, m, 0);
        const end = last.toISOString().slice(0, 10);
        const start = `${period}-01`;
        void countAbsencesInRange(institutionId, start, end).then(setAbsentKpi);
    }, [institutionId, period, attendance.length]);

    useEffect(() => {
        if (!institutionId) return;
        return onSnapshot(doc(db, 'users', institutionId), (snap) => {
            setInstitutionMerchant(snap.exists() ? (snap.data() as Record<string, unknown>) : null);
        });
    }, [institutionId]);

    useEffect(() => {
        if (!owner || !institutionId) {
            setOwnerAuditLogs([]);
            setOwnerAuditErr(null);
            return;
        }
        return subscribeHrAuditLogs(
            institutionId,
            setOwnerAuditLogs,
            (e) => setOwnerAuditErr(e.message),
            2000
        );
    }, [owner, institutionId]);

    useEffect(() => {
        if (!owner || !institutionId) return;
        return subscribePayrollSettings(
            institutionId,
            (row) => {
                const f = row ?? { ...DEFAULT_HR_PAYROLL_FISCAL, institutionId };
                setFiscalForm({
                    taxRateIpr: String(f.taxRateIpr ?? 0),
                    socialRateEmployee: String(f.socialRateEmployee ?? 0),
                    socialRateEmployer: String(f.socialRateEmployer ?? 0),
                    cnssMaxContributableMonthly:
                        f.cnssMaxContributableMonthly == null ? '' : String(f.cnssMaxContributableMonthly),
                });
            },
            (e) => setErr(e.message)
        );
    }, [owner, institutionId]);

    const activeVerified = useMemo(
        () =>
            employees.filter(
                (e) =>
                    e.employmentStatus === 'active' &&
                    (e.kycStatus === 'verified' || e.kycStatus === undefined || e.kycStatus === null)
            ),
        [employees]
    );

    const kpi = useMemo(() => {
        const m = employees.filter((e) => e.gender === 'M' && e.employmentStatus === 'active').length;
        const f = employees.filter((e) => e.gender === 'F' && e.employmentStatus === 'active').length;
        const mass = activeVerified.reduce((s, e) => s + (e.baseSalaryMonthly || 0), 0);
        const soon = employees.filter((e) => {
            if (!e.contractEndDate) return false;
            const d = new Date(e.contractEndDate);
            const now = new Date();
            const diff = (d.getTime() - now.getTime()) / 864e5;
            return diff >= 0 && diff <= 30;
        });
        const rate = absentKpi.totalRecords > 0 ? Math.round((absentKpi.absent / absentKpi.totalRecords) * 1000) / 10 : 0;
        return { m, f, mass, soon, rate };
    }, [employees, activeVerified, absentKpi]);

    const paidRuns = useMemo(() => runs.filter((r) => r.status === 'paid'), [runs]);

    const updateRunLineVars = useCallback(
        async (run: HrPayrollRun, idx: number, vars: LineVariableInput) => {
            if (!run.id) return;
            const line = run.lines[idx];
            const emp = employees.find((e) => e.id === line.employeeId);
            if (!emp) return;
            const merged: LineVariableInput = {
                bonuses: vars.bonuses ?? line.bonuses,
                overtimeAmount: vars.overtimeAmount ?? line.overtimeAmount,
                absenceDeduction: vars.absenceDeduction ?? line.absenceDeduction,
                advanceRepayment: vars.advanceRepayment ?? line.advanceRepayment,
                loanRepayment: vars.loanRepayment ?? (line.loanRepayment ?? 0),
            };
            const nl = computePayrollLineDetail(emp, payrollParamsFromRun(run), merged);
            const lines = [...run.lines];
            lines[idx] = {
                ...nl,
                advanceRepaymentAutoSuggested:
                    vars.advanceRepayment !== undefined ? false : line.advanceRepaymentAutoSuggested,
                loanRepaymentAutoSuggested:
                    vars.loanRepayment !== undefined ? false : line.loanRepaymentAutoSuggested,
            };
            await updatePayrollRunLines(run.id, lines);
        },
        [employees]
    );

    const openCreate = () => {
        setEditingId(null);
        setForm(emptyForm);
        setModalOpen(true);
    };
    const openEdit = (e: HrEmployee) => {
        setEditingId(e.id!);
        setForm({
            fullName: e.fullName,
            email: e.email ?? '',
            phone: e.phone ?? '',
            gender: e.gender ?? '',
            jobRole: e.jobRole,
            employmentStatus: e.employmentStatus,
            kycStatus: e.kycStatus ?? 'pending',
            baseSalaryMonthly: e.baseSalaryMonthly,
            employeeNumber: e.employeeNumber ?? '',
            department: e.department ?? '',
            departmentId: e.departmentId ?? '',
            hireDate: e.hireDate ?? '',
            contractEndDate: e.contractEndDate ?? '',
            address: e.address ?? '',
            mobileMoneyNumber: e.mobileMoneyNumber ?? '',
            iban: e.iban ?? '',
            swiftBic: e.swiftBic ?? '',
        });
        setModalOpen(true);
    };

    const submitForm = async (ev: React.FormEvent) => {
        ev.preventDefault();
        if (!institutionId || !canHr) return;
        setSaving(true);
        try {
            if (editingId) {
                if (!user?.uid) throw new Error('Session requise');
                await updateEmployee(editingId, form, {
                    actorUid: user.uid,
                    salaryChangeNote: salaryChangeNote.trim(),
                });
            } else await addEmployee(institutionId, form);
            setModalOpen(false);
        } catch (e) {
            alert(e instanceof Error ? e.message : 'Erreur');
        } finally {
            setSaving(false);
        }
    };

    const onKyc = async (emp: HrEmployee) => {
        if (!emp.id || !user?.uid || !canHr) return;
        await verifyEmployeeKyc(emp.id, user.uid);
    };

    const saveStaffHrRole = async (staffId: string, role: string) => {
        const patch =
            role === ''
                ? { hrInstitutionRole: deleteField(), updatedAt: serverTimestamp() }
                : { hrInstitutionRole: role, updatedAt: serverTimestamp() };
        await updateDoc(doc(db, 'users', staffId), patch);
        setStaffHrRoles((r) => {
            const n = { ...r };
            if (role === '') delete n[staffId];
            else n[staffId] = role;
            return n;
        });
    };

    const brandSource =
        brandingProfileForMicrofinanceStaff(
            profile ?? undefined,
            institutionMerchant as Parameters<typeof brandingProfileForMicrofinanceStaff>[1],
        ) ?? profile;
    const branding = buildMfInstitutionBranding(brandSource ?? undefined, user, '');

    const applyPayrollSuggestions = useCallback(
        async (r: HrPayrollRun) => {
            if (!r.id || !institutionId) return;
            const sug = await buildPayrollDeductionSuggestions(
                institutionId,
                r.period,
                employees,
                hrFlags.employeeLoans
            );
            const params = payrollParamsFromRun(r);
            const newLines = r.lines.map((line) => {
                const emp = employees.find((x) => x.id === line.employeeId);
                if (!emp) return line;
                const s = sug[line.employeeId] ?? { advanceRepayment: 0, loanRepayment: 0 };
                const row = computePayrollLineDetail(emp, params, {
                    bonuses: line.bonuses,
                    overtimeAmount: line.overtimeAmount,
                    absenceDeduction: line.absenceDeduction,
                    advanceRepayment: s.advanceRepayment,
                    loanRepayment: s.loanRepayment,
                });
                return {
                    ...row,
                    advanceRepaymentAutoSuggested: s.advanceRepayment > 0.005,
                    loanRepaymentAutoSuggested: s.loanRepayment > 0.005,
                };
            });
            await updatePayrollRunLines(r.id, newLines);
        },
        [institutionId, employees, hrFlags.employeeLoans]
    );

    const payslipForEmployee = (e: HrEmployee) => {
        for (const r of paidRuns) {
            const line = r.lines.find((l) => l.employeeId === e.id);
            if (line) {
                printHrPayslip(
                    {
                        institutionName: branding.institutionName,
                        address: branding.agencyAddress,
                        phone: branding.institutionPhone,
                        logoUrl: branding.institutionLogoUrl,
                    },
                    r.period,
                    line,
                    'USD',
                    fiscalSnapshotFromRun(r)
                );
                return;
            }
        }
    };

    if (authLoading) {
        return (
            <div className="flex justify-center py-24">
                <Loader2 className="h-8 w-8 text-amber-500 animate-spin" />
            </div>
        );
    }
    if (!allowed) {
        return (
            <div className="p-8 text-center text-gray-400">
                {t('hr_access_denied')}
                <Link href="/dashboard" className="block mt-4 text-amber-500">
                    Retour
                </Link>
            </div>
        );
    }

    const tabs: { k: Tab; icon: typeof Users; label: string }[] = [
        { k: 'pilotage', icon: LayoutDashboard, label: t('hr_tab_pilotage') },
        { k: 'staff', icon: Users, label: t('hr_tab_staff') },
        { k: 'payroll_cycle', icon: Wallet, label: t('hr_tab_payroll_cycle') },
        ...(canExportPayroll
            ? [{ k: 'payroll_exports' as Tab, icon: Download, label: t('hr_tab_pay_exports') }]
            : []),
        { k: 'advances', icon: Banknote, label: t('hr_tab_advances') },
        ...(canViewLeavesTab ? [{ k: 'leaves' as Tab, icon: Plane, label: t('hr_tab_leaves') }] : []),
        ...(canHr ? [{ k: 'profile_requests' as Tab, icon: UserCog, label: t('hr_tab_profile_requests') }] : []),
        ...(hrFlags.employeeLoans
            ? [{ k: 'employee_loans' as Tab, icon: Landmark, label: t('hr_tab_employee_loans') }]
            : []),
        { k: 'departments', icon: Building2, label: t('hr_tab_departments') },
        { k: 'attendance', icon: CalendarDays, label: t('hr_tab_attendance') },
        ...(owner
            ? [
                  { k: 'hr_direction' as Tab, icon: Activity, label: t('hr_tab_direction') },
                  { k: 'fiscal_params' as Tab, icon: Settings, label: t('hr_tab_fiscal_params') },
                  { k: 'access' as Tab, icon: Shield, label: t('hr_tab_access') },
              ]
            : []),
    ];

    return (
        <div className="space-y-6 p-4 md:p-8 max-w-7xl mx-auto">
            <header className="flex flex-col gap-2">
                <h1 className="text-2xl font-black text-white flex items-center gap-2">
                    <Users className="h-7 w-7 text-amber-500" />
                    {t('hr_pilotage_title')}
                </h1>
                <p className="text-sm text-gray-500">
                    {t('hr_pilotage_subtitle')} — {t(workforceKey as 'hr_label_workforce_default')}
                </p>
                {getHrInstitutionRole(profile ?? undefined) && (
                    <p className="text-xs text-violet-400 font-bold uppercase tracking-wider">
                        {t('hr_your_role')}:{' '}
                        {getHrInstitutionRole(profile ?? undefined) === 'accountant'
                            ? t('hr_role_accountant')
                            : t('hr_role_hr_manager')}
                    </p>
                )}
            </header>

            {err && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-sm">{err}</div>}

            <nav className="flex flex-wrap gap-2">
                {tabs.map(({ k, icon: Icon, label }) => (
                    <button
                        key={k}
                        type="button"
                        onClick={() => setTab(k)}
                        className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wide border transition-colors ${
                            tab === k
                                ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                                : 'border-white/10 text-gray-400 hover:border-white/20'
                        }`}
                    >
                        <Icon className="h-4 w-4" />
                        {label}
                    </button>
                ))}
            </nav>

            {tab === 'pilotage' && (
                <div className="space-y-6">
                    {owner && institutionId && (
                        <HrPilotageOwnerAlerts
                            employees={employees}
                            runs={runs}
                            auditLogs={ownerAuditLogs}
                            onOpenDirection={() => setTab('hr_direction')}
                        />
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <KpiCard
                            label={t('hr_kpi_headcount')}
                            value={`${employees.filter((e) => e.employmentStatus === 'active').length}`}
                            sub={`H ${kpi.m} / F ${kpi.f}`}
                        />
                        <KpiCard label={t('hr_kpi_payroll_mass')} value={`${kpi.mass.toFixed(0)} $`} sub={t('hr_kpi_payroll_mass_sub')} />
                        <KpiCard label={t('hr_kpi_absence')} value={`${kpi.rate} %`} sub={t('hr_kpi_absence_sub')} />
                        <KpiCard label={t('hr_kpi_contracts')} value={`${kpi.soon.length}`} sub={t('hr_kpi_contracts_sub')} />
                    </div>
                    <HrPilotagePayrollChart runs={runs} />
                </div>
            )}

            {tab === 'staff' && (
                <section className="space-y-4">
                    {canHr && (
                        <button
                            type="button"
                            onClick={openCreate}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase"
                        >
                            <Plus className="h-4 w-4" /> {t('hr_add_employee')}
                        </button>
                    )}
                    <div className="rounded-2xl border border-white/10 overflow-hidden">
                        {loading ? (
                            <Loader2 className="m-8 mx-auto animate-spin text-amber-500" />
                        ) : (
                            <table className="w-full text-sm">
                                <thead className="text-[10px] uppercase text-gray-500 border-b border-white/10">
                                    <tr>
                                        <th className="p-3 text-left">{t('hr_col_name')}</th>
                                        <th className="p-3">{t('hr_col_role')}</th>
                                        <th className="p-3">{t('hr_col_status')}</th>
                                        <th className="p-3">{t('hr_col_kyc')}</th>
                                        <th className="p-3 text-right">{t('hr_col_base_salary')}</th>
                                        <th className="p-3" />
                                    </tr>
                                </thead>
                                <tbody>
                                    {employees.map((e) => (
                                        <tr key={e.id} className="border-b border-white/5">
                                            <td className="p-3 text-white font-medium">{e.fullName}</td>
                                            <td className="p-3 text-gray-400">{e.jobRole}</td>
                                            <td className="p-3 text-xs">{e.employmentStatus}</td>
                                            <td className="p-3 text-xs">{e.kycStatus || '—'}</td>
                                            <td className="p-3 text-right text-amber-400 font-mono">
                                                {(e.baseSalaryMonthly ?? 0).toFixed(2)} $
                                            </td>
                                            <td className="p-3">
                                                <div className="flex gap-1 justify-end flex-wrap">
                                                    {canHr && e.kycStatus !== 'verified' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => onKyc(e)}
                                                            className="text-[10px] font-black uppercase px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-400"
                                                        >
                                                            {t('hr_verify_validate')}
                                                        </button>
                                                    )}
                                                    {canHr && (
                                                        <>
                                                            <button type="button" onClick={() => openEdit(e)} className="p-1 text-gray-400">
                                                                <Pencil className="h-4 w-4" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={deletingId === e.id}
                                                                onClick={async () => {
                                                                    if (!e.id || !window.confirm(String(t('hr_delete_confirm')))) return;
                                                                    setDeletingId(e.id);
                                                                    await deleteEmployee(
                                                                        e.id,
                                                                        user?.uid ? { actorUid: user.uid } : undefined
                                                                    );
                                                                    setDeletingId(null);
                                                                }}
                                                                className="p-1 text-rose-400"
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </button>
                                                        </>
                                                    )}
                                                    {paidRuns.some((r) => r.lines.some((l) => l.employeeId === e.id)) && (
                                                        <button
                                                            type="button"
                                                            onClick={() => payslipForEmployee(e)}
                                                            className="text-[10px] font-black uppercase px-2 py-1 rounded-lg bg-violet-500/20 text-violet-300 inline-flex items-center gap-1"
                                                        >
                                                            <FileText className="h-3 w-3" /> PDF
                                                        </button>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                </section>
            )}

            {tab === 'hr_direction' && owner && institutionId && user?.uid && (
                <HrOwnerIntelligence
                    institutionId={institutionId}
                    institutionName={branding.institutionName}
                    runs={runs}
                    employees={employees}
                    staffList={staffList}
                    ownerUid={user.uid}
                    ownerDisplayName={profile?.name || profile?.email || user.uid}
                    auditLogs={ownerAuditLogs}
                    auditErr={ownerAuditErr}
                />
            )}

            {tab === 'payroll_exports' && canExportPayroll && institutionId && user?.uid && (
                <PayrollPaymentExport
                    institutionId={institutionId}
                    runs={runs}
                    employees={employees}
                    owner={owner}
                    userUid={user.uid}
                    debtorName={branding.institutionName}
                />
            )}

            {tab === 'payroll_cycle' && (
                <section className="space-y-6">
                    <div className="flex flex-wrap gap-4 items-end">
                        <label className="text-xs text-gray-500">
                            Période (AAAA-MM)
                            <input
                                value={period}
                                onChange={(e) => setPeriod(e.target.value)}
                                className="block mt-1 rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white"
                            />
                        </label>
                        {canHr && (
                            <button
                                type="button"
                                onClick={async () => {
                                    if (!user?.uid) return;
                                    await createPayrollRunDraft(institutionId, period, user.uid, undefined, {
                                        includeEmployeeLoanSuggestions: hrFlags.employeeLoans,
                                    });
                                }}
                                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase"
                            >
                                {t('hr_new_payroll_draft')}
                            </button>
                        )}
                    </div>
                    {runs.map((r) => (
                        <div key={r.id} className="rounded-2xl border border-white/10 p-5 space-y-4 bg-[#0f172a]/60">
                            <div className="flex flex-wrap justify-between gap-2">
                                <div>
                                    <p className="text-white font-black">{r.period}</p>
                                    <p className="text-xs text-gray-500">
                                        {t('hr_status_payroll')}: {r.status}
                                    </p>
                                    <p className="text-[10px] text-slate-500 mt-1">
                                        {t('hr_payroll_rates_snapshot')}: IPR {r.iprPercentOnTaxable}% ·{' '}
                                        {t('hr_fiscal_abbr_se')} {r.cnssEmployeePercent}%
                                        {(r.cnssEmployerPercent ?? 0) > 0
                                            ? ` · ${t('hr_fiscal_abbr_sp')} ${r.cnssEmployerPercent}%`
                                            : ''}
                                        {' · '}
                                        {r.cnssMaxContributableMonthly != null && r.cnssMaxContributableMonthly > 0
                                            ? `${t('hr_fiscal_abbr_plaf')} ${r.cnssMaxContributableMonthly} $`
                                            : t('hr_fiscal_no_ceiling')}
                                    </p>
                                </div>
                                <p className="text-emerald-400 font-mono font-bold">
                                    {t('hr_net_total')}: {sumNetPay(r.lines).toFixed(2)} $
                                </p>
                            </div>
                            {(canHr && (r.status === 'draft' || r.status === 'awaiting_hr_validation')) || canAcct ? (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-xs">
                                        <thead>
                                            <tr className="text-gray-500 text-left">
                                                <th className="p-2">{t('hr_col_name')}</th>
                                                <th className="p-2">+Primes</th>
                                                <th className="p-2">+HS</th>
                                                <th className="p-2">-Abs</th>
                                                <th className="p-2">-Av.</th>
                                                {hrFlags.employeeLoans ? (
                                                    <th className="p-2">{t('hr_payroll_col_loan')}</th>
                                                ) : null}
                                                <th className="p-2">Net</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {r.lines.map((line, idx) => (
                                                <tr key={`${line.employeeId}-${idx}`} className="border-t border-white/5">
                                                    <td className="p-2 text-white">{line.fullName}</td>
                                                    {canHr && (r.status === 'draft' || r.status === 'awaiting_hr_validation') ? (
                                                        <>
                                                            <td className="p-1">
                                                                <VarInput
                                                                    v={line.bonuses}
                                                                    onCommit={(n) => void updateRunLineVars(r, idx, { bonuses: n })}
                                                                />
                                                            </td>
                                                            <td className="p-1">
                                                                <VarInput
                                                                    v={line.overtimeAmount}
                                                                    onCommit={(n) => void updateRunLineVars(r, idx, { overtimeAmount: n })}
                                                                />
                                                            </td>
                                                            <td className="p-1">
                                                                <VarInput
                                                                    v={line.absenceDeduction}
                                                                    onCommit={(n) => void updateRunLineVars(r, idx, { absenceDeduction: n })}
                                                                />
                                                            </td>
                                                            <td
                                                                className={`p-1 ${line.advanceRepaymentAutoSuggested ? 'bg-sky-500/15 rounded' : ''}`}
                                                            >
                                                                <VarInput
                                                                    v={line.advanceRepayment}
                                                                    highlight={!!line.advanceRepaymentAutoSuggested}
                                                                    onCommit={(n) => void updateRunLineVars(r, idx, { advanceRepayment: n })}
                                                                />
                                                            </td>
                                                            {hrFlags.employeeLoans ? (
                                                                <td
                                                                    className={`p-1 ${line.loanRepaymentAutoSuggested ? 'bg-sky-500/15 rounded' : ''}`}
                                                                >
                                                                    <VarInput
                                                                        v={line.loanRepayment ?? 0}
                                                                        highlight={!!line.loanRepaymentAutoSuggested}
                                                                        onCommit={(n) =>
                                                                            void updateRunLineVars(r, idx, { loanRepayment: n })
                                                                        }
                                                                    />
                                                                </td>
                                                            ) : null}
                                                        </>
                                                    ) : (
                                                        <>
                                                            <td className="p-2">{line.bonuses}</td>
                                                            <td className="p-2">{line.overtimeAmount}</td>
                                                            <td className="p-2">{line.absenceDeduction}</td>
                                                            <td
                                                                className={`p-2 ${line.advanceRepaymentAutoSuggested ? 'bg-sky-500/15 rounded' : ''}`}
                                                            >
                                                                {line.advanceRepayment}
                                                            </td>
                                                            {hrFlags.employeeLoans ? (
                                                                <td
                                                                    className={`p-2 ${line.loanRepaymentAutoSuggested ? 'bg-sky-500/15 rounded' : ''}`}
                                                                >
                                                                    {line.loanRepayment ?? 0}
                                                                </td>
                                                            ) : null}
                                                        </>
                                                    )}
                                                    <td className="p-2 text-emerald-400 font-mono">{line.netPay.toFixed(2)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : null}
                            <div className="flex flex-wrap gap-2">
                                {canHr &&
                                    hrFlags.payrollDeductionSuggestions &&
                                    (r.status === 'draft' || r.status === 'awaiting_hr_validation') &&
                                    r.id && (
                                        <button
                                            type="button"
                                            onClick={() => void applyPayrollSuggestions(r)}
                                            className="px-3 py-2 rounded-xl border border-amber-500/40 text-amber-200 text-xs font-bold"
                                        >
                                            {t('hr_apply_suggestions')}
                                        </button>
                                    )}
                                {canHr && r.status === 'draft' && r.id && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setPayrollRunStatus(r.id!, 'awaiting_hr_validation', {
                                                hrValidatedAt: serverTimestamp(),
                                                hrValidatedBy: user?.uid,
                                            })
                                        }
                                        className="px-3 py-2 rounded-xl bg-blue-500/20 text-blue-300 text-xs font-bold"
                                    >
                                        {t('hr_wf_submit_hr')}
                                    </button>
                                )}
                                {canSubmitHr && r.status === 'awaiting_hr_validation' && r.id && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setPayrollRunStatus(r.id!, 'awaiting_accountant', {
                                                submittedToAccountantAt: serverTimestamp(),
                                            })
                                        }
                                        className="px-3 py-2 rounded-xl bg-violet-500/20 text-violet-300 text-xs font-bold"
                                    >
                                        {t('hr_wf_to_accountant')}
                                    </button>
                                )}
                                {canAcct && r.status === 'awaiting_accountant' && r.id && user?.uid && (
                                    <button
                                        type="button"
                                        onClick={() => accountantApproveRun(r.id!, user.uid)}
                                        className="px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-bold"
                                    >
                                        {t('hr_wf_accountant_approve')}
                                    </button>
                                )}
                                {canPay && r.status === 'accountant_approved' && r.id && user?.uid && (
                                    <button
                                        type="button"
                                        onClick={() => markPayrollRunPaid({ ...r, id: r.id! }, user.uid)}
                                        className="px-3 py-2 rounded-xl bg-amber-500 text-slate-900 text-xs font-black"
                                    >
                                        {t('hr_wf_mark_paid')}
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </section>
            )}

            {tab === 'advances' && (
                <section className="space-y-4">
                    {canHr && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-2xl border border-white/10">
                            <select
                                value={advForm.employeeId}
                                onChange={(e) => setAdvForm({ ...advForm, employeeId: e.target.value })}
                                className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                            >
                                <option value="">{t('hr_select_employee')}</option>
                                {employees.map((e) => (
                                    <option key={e.id} value={e.id}>
                                        {e.fullName}
                                    </option>
                                ))}
                            </select>
                            <input
                                type="number"
                                placeholder="Montant"
                                value={advForm.amount}
                                onChange={(e) => setAdvForm({ ...advForm, amount: e.target.value })}
                                className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                            />
                            <button
                                type="button"
                                onClick={async () => {
                                    const emp = employees.find((e) => e.id === advForm.employeeId);
                                    if (!emp || !user?.uid) return;
                                    await requestSalaryAdvance({
                                        institutionId,
                                        employeeId: emp.id!,
                                        employeeName: emp.fullName,
                                        amount: parseFloat(advForm.amount) || 0,
                                        reason: advForm.reason,
                                        requestedBy: user.uid,
                                    });
                                    setAdvForm({ employeeId: '', amount: '', reason: '' });
                                }}
                                className="rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase py-2"
                            >
                                {t('hr_request_advance')}
                            </button>
                        </div>
                    )}
                    <div className="space-y-2">
                        {advances.map((a) => (
                            <div
                                key={a.id}
                                className="flex flex-wrap items-center justify-between p-4 rounded-xl border border-white/10 bg-[#0f172a]/60"
                            >
                                <div>
                                    <p className="text-white font-bold">{a.employeeName}</p>
                                    <p className="text-xs text-gray-500">
                                        {a.amount.toFixed(2)} $ — {a.status}
                                        {a.status === 'disbursed' && (
                                            <>
                                                {' '}
                                                · {t('hr_advance_remaining')}:{' '}
                                                {(a.remainingBalance != null ? a.remainingBalance : a.amount).toFixed(2)} $
                                            </>
                                        )}
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    {canAcct && a.status === 'pending_accountant' && a.id && user?.uid && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => accountantValidateAdvance(a.id!, user.uid, true)}
                                                className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold inline-flex items-center gap-1"
                                            >
                                                <CheckCircle2 className="h-4 w-4" />
                                                {t('hr_approve')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => accountantValidateAdvance(a.id!, user.uid, false, 'Refus')}
                                                className="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-400 text-xs font-bold inline-flex items-center gap-1"
                                            >
                                                <XCircle className="h-4 w-4" />
                                                {t('hr_reject')}
                                            </button>
                                        </>
                                    )}
                                    {canAcct && a.status === 'approved' && a.id && (
                                        <button
                                            type="button"
                                            onClick={() => markAdvanceDisbursed(a.id!)}
                                            className="px-3 py-1 rounded-lg bg-violet-500/20 text-violet-300 text-xs font-bold"
                                        >
                                            {t('hr_mark_disbursed')}
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {tab === 'leaves' && canViewLeavesTab && (
                <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-lg font-bold text-white">{t('hr_leaves_title')}</h2>
                        {leavesAsAccountantReadOnly ? (
                            <span className="text-[10px] font-black uppercase tracking-wider text-sky-400/90 border border-sky-500/30 bg-sky-500/10 px-2 py-1 rounded-lg">
                                {t('hr_leaves_readonly')}
                            </span>
                        ) : null}
                    </div>
                    {!leavesAsAccountantReadOnly ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 p-4 rounded-2xl border border-white/10">
                        <select
                            value={leaveForm.employeeId}
                            onChange={(e) => setLeaveForm({ ...leaveForm, employeeId: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="">{t('hr_select_employee')}</option>
                            {employees.map((e) => (
                                <option key={e.id} value={e.id!}>
                                    {e.fullName}
                                </option>
                            ))}
                        </select>
                        <select
                            value={leaveForm.leaveType}
                            onChange={(e) =>
                                setLeaveForm({
                                    ...leaveForm,
                                    leaveType: e.target.value as HrLeaveRequest['leaveType'],
                                })
                            }
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="annual">Annuel</option>
                            <option value="sick">Maladie</option>
                            <option value="unpaid">Sans solde</option>
                            <option value="other">Autre</option>
                        </select>
                        <input
                            type="date"
                            value={leaveForm.startDate}
                            onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <input
                            type="date"
                            value={leaveForm.endDate}
                            onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <input
                            value={leaveForm.note}
                            onChange={(e) => setLeaveForm({ ...leaveForm, note: e.target.value })}
                            placeholder={t('hr_leave_note')}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm md:col-span-2"
                        />
                        <button
                            type="button"
                            onClick={async () => {
                                const emp = employees.find((e) => e.id === leaveForm.employeeId);
                                if (!emp || !user?.uid) return;
                                await createLeaveRequest({
                                    institutionId,
                                    employeeId: emp.id!,
                                    employeeName: emp.fullName,
                                    leaveType: leaveForm.leaveType,
                                    startDate: leaveForm.startDate,
                                    endDate: leaveForm.endDate,
                                    note: leaveForm.note,
                                    requestedBy: user.uid,
                                });
                            }}
                            className="rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase py-2"
                        >
                            {t('hr_leave_submit')}
                        </button>
                    </div>
                    ) : null}
                    <ul className="space-y-2">
                        {leaveRequests.map((l) => (
                            <li
                                key={l.id}
                                className="p-4 rounded-xl border border-white/10 bg-[#0f172a]/60 flex flex-wrap justify-between gap-2"
                            >
                                <div>
                                    <p className="text-white font-bold">{l.employeeName}</p>
                                    <p className="text-xs text-gray-500">
                                        {l.startDate} → {l.endDate} · {l.leaveType} ·{' '}
                                        {l.status === 'pending_manager'
                                            ? t('hr_leave_pending')
                                            : l.status === 'approved'
                                              ? t('hr_leave_approved')
                                              : t('hr_leave_rejected')}
                                    </p>
                                    {l.note ? <p className="text-xs text-gray-400 mt-1">{l.note}</p> : null}
                                </div>
                                {l.status === 'pending_manager' && l.id && user?.uid && canHr ? (
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() =>
                                                void approveLeaveRequest(l.id!, user.uid!, {
                                                    institutionId: l.institutionId,
                                                    employeeId: l.employeeId,
                                                    startDate: l.startDate,
                                                    endDate: l.endDate,
                                                    note: l.note,
                                                })
                                            }
                                            className="px-3 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 text-xs font-bold"
                                        >
                                            {t('hr_leave_approve')}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const reason = window.prompt('Motif du refus ?') ?? '';
                                                void rejectLeaveRequest(l.id!, user.uid!, reason);
                                            }}
                                            className="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-400 text-xs font-bold"
                                        >
                                            {t('hr_leave_reject')}
                                        </button>
                                    </div>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {tab === 'employee_loans' && hrFlags.employeeLoans && canHr && (
                <section className="space-y-4">
                    <h2 className="text-lg font-bold text-white">{t('hr_loans_title')}</h2>
                    <p className="text-xs text-gray-500">{t('hr_feature_loans_plan')}</p>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-4 rounded-2xl border border-white/10">
                        <select
                            value={loanForm.employeeId}
                            onChange={(e) => setLoanForm({ ...loanForm, employeeId: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="">{t('hr_select_employee')}</option>
                            {employees.map((e) => (
                                <option key={e.id} value={e.id!}>
                                    {e.fullName}
                                </option>
                            ))}
                        </select>
                        <input
                            type="number"
                            placeholder={t('hr_loan_principal')}
                            value={loanForm.principal}
                            onChange={(e) => setLoanForm({ ...loanForm, principal: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <input
                            type="number"
                            placeholder={t('hr_loan_rate')}
                            value={loanForm.annualRatePercent}
                            onChange={(e) => setLoanForm({ ...loanForm, annualRatePercent: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <input
                            type="number"
                            placeholder={t('hr_loan_duration')}
                            value={loanForm.durationMonths}
                            onChange={(e) => setLoanForm({ ...loanForm, durationMonths: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <input
                            placeholder={t('hr_loan_start_period')}
                            value={loanForm.startPeriod}
                            onChange={(e) => setLoanForm({ ...loanForm, startPeriod: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <button
                            type="button"
                            onClick={async () => {
                                const emp = employees.find((e) => e.id === loanForm.employeeId);
                                if (!emp || !user?.uid) return;
                                await createEmployeeLoan({
                                    institutionId,
                                    employeeId: emp.id!,
                                    employeeName: emp.fullName,
                                    principal: parseFloat(loanForm.principal) || 0,
                                    annualRatePercent: parseFloat(loanForm.annualRatePercent) || 0,
                                    durationMonths: parseInt(loanForm.durationMonths, 10) || 12,
                                    startPeriod: loanForm.startPeriod.trim(),
                                    createdBy: user.uid,
                                });
                                setLoanForm({
                                    employeeId: '',
                                    principal: '',
                                    annualRatePercent: '12',
                                    durationMonths: '12',
                                    startPeriod: new Date().toISOString().slice(0, 7),
                                });
                            }}
                            className="rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase py-2"
                        >
                            {t('hr_loan_create')}
                        </button>
                    </div>
                    <ul className="space-y-2">
                        {employeeLoans.map((loan) => {
                            const inst = loan.installments || [];
                            const paidN = inst.filter((i) => i.paid).length;
                            return (
                                <li
                                    key={loan.id}
                                    className="p-4 rounded-xl border border-white/10 bg-[#0f172a]/60 flex flex-wrap justify-between gap-2"
                                >
                                    <div>
                                        <p className="text-white font-bold">{loan.employeeName}</p>
                                        <p className="text-xs text-gray-500">
                                            {loan.principal.toFixed(2)} $ · {loan.annualRatePercent}% ·{' '}
                                            {paidN}/{inst.length} {t('hr_loan_installments')} · {loan.status}
                                        </p>
                                    </div>
                                    {loan.id && loan.status === 'active' ? (
                                        <button
                                            type="button"
                                            onClick={() => void setEmployeeLoanSuspended(loan.id!, true)}
                                            className="text-xs text-amber-400 font-bold"
                                        >
                                            {t('hr_loan_suspend')}
                                        </button>
                                    ) : null}
                                    {loan.id && loan.status === 'suspended' ? (
                                        <button
                                            type="button"
                                            onClick={() => void setEmployeeLoanSuspended(loan.id!, false)}
                                            className="text-xs text-emerald-400 font-bold"
                                        >
                                            {t('hr_loan_resume')}
                                        </button>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                </section>
            )}

            {tab === 'departments' && canHr && (
                <section className="space-y-4">
                    <button
                        type="button"
                        onClick={() => {
                            setEditDept(null);
                            setDeptName('');
                            setDeptModal(true);
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase"
                    >
                        {t('hr_add_department')}
                    </button>
                    <ul className="space-y-2">
                        {departments.map((d) => (
                            <li key={d.id} className="flex justify-between items-center p-3 rounded-xl border border-white/10">
                                <span className="text-white">{d.name}</span>
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditDept(d);
                                            setDeptName(d.name);
                                            setDeptModal(true);
                                        }}
                                        className="text-xs text-amber-400"
                                    >
                                        {t('hr_edit')}
                                    </button>
                                    <button type="button" onClick={() => d.id && deleteDepartment(d.id)} className="text-xs text-rose-400">
                                        {t('hr_delete')}
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {tab === 'attendance' && canHr && (
                <section className="space-y-4">
                    <div className="flex flex-wrap gap-3">
                        <select
                            value={attForm.employeeId}
                            onChange={(e) => setAttForm({ ...attForm, employeeId: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="">{t('hr_select_employee')}</option>
                            {employees.map((e) => (
                                <option key={e.id} value={e.id!}>
                                    {e.fullName}
                                </option>
                            ))}
                        </select>
                        <input
                            type="date"
                            value={attForm.date}
                            onChange={(e) => setAttForm({ ...attForm, date: e.target.value })}
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        />
                        <select
                            value={attForm.status}
                            onChange={(e) =>
                                setAttForm({ ...attForm, status: e.target.value as HrAttendanceRecord['status'] })
                            }
                            className="rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                        >
                            <option value="present">Présent</option>
                            <option value="absent">Absent</option>
                            <option value="leave">Congé</option>
                            <option value="half_day">1/2 journée</option>
                        </select>
                        <button
                            type="button"
                            onClick={() =>
                                user?.uid &&
                                attForm.employeeId &&
                                recordAttendance({
                                    institutionId,
                                    employeeId: attForm.employeeId,
                                    date: attForm.date,
                                    status: attForm.status,
                                    recordedBy: user.uid,
                                })
                            }
                            className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                        >
                            {t('hr_save_attendance')}
                        </button>
                    </div>
                    <ul className="text-sm text-gray-400 space-y-1 max-h-64 overflow-y-auto">
                        {attendance.map((a) => (
                            <li key={a.id}>
                                {a.date} — {a.employeeId} — {a.status}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {tab === 'profile_requests' && canHr && (
                <section className="space-y-4">
                    <h2 className="text-lg font-bold text-white">{t('hr_profile_requests_title')}</h2>
                    {profileChangeReqs.length === 0 ? (
                        <p className="text-gray-500 text-sm">{t('hr_profile_req_none')}</p>
                    ) : (
                        <div className="space-y-3">
                            {profileChangeReqs.map((req) => {
                                const emp = employees.find((e) => e.id === req.employeeId);
                                const who = emp?.fullName || req.employeeId;
                                return (
                                    <div
                                        key={req.id}
                                        className="rounded-xl border border-white/10 p-4 space-y-2 bg-[#0f172a]/40"
                                    >
                                        <div className="text-sm text-white font-bold">{who}</div>
                                        <ul className="text-xs text-gray-400 space-y-1">
                                            {req.proposedPhone ? (
                                                <li>
                                                    {t('hr_profile_req_phone')}: {req.proposedPhone}
                                                </li>
                                            ) : null}
                                            {req.proposedAddress ? (
                                                <li>
                                                    {t('hr_profile_req_addr')}: {req.proposedAddress}
                                                </li>
                                            ) : null}
                                            {req.proposedMobileMoney ? (
                                                <li>
                                                    {t('hr_profile_req_mm')}: {req.proposedMobileMoney}
                                                </li>
                                            ) : null}
                                            {req.note ? (
                                                <li>
                                                    {t('hr_profile_req_note')}: {req.note}
                                                </li>
                                            ) : null}
                                        </ul>
                                        <div className="flex flex-wrap gap-2 pt-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!req.id || !user?.uid) return;
                                                    void (async () => {
                                                        try {
                                                            await approveEmployeeProfileRequest(req.id!, req, user.uid);
                                                        } catch (e: unknown) {
                                                            setErr(e instanceof Error ? e.message : String(e));
                                                        }
                                                    })();
                                                }}
                                                className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black uppercase"
                                            >
                                                {t('hr_profile_req_approve')}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (!req.id || !user?.uid) return;
                                                    const reason =
                                                        typeof window !== 'undefined'
                                                            ? window.prompt(
                                                                  t('hr_leave_reject') + ' — motif (optionnel)'
                                                              )
                                                            : '';
                                                    void (async () => {
                                                        try {
                                                            await rejectEmployeeProfileRequest(
                                                                req.id!,
                                                                user.uid,
                                                                reason || undefined
                                                            );
                                                        } catch (e: unknown) {
                                                            setErr(e instanceof Error ? e.message : String(e));
                                                        }
                                                    })();
                                                }}
                                                className="px-3 py-2 rounded-xl border border-rose-500/40 text-rose-300 text-xs font-black uppercase"
                                            >
                                                {t('hr_profile_req_reject')}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}

            {tab === 'fiscal_params' && owner && (
                <section className="space-y-4 max-w-xl">
                    <h2 className="text-lg font-bold text-white">{t('hr_fiscal_title')}</h2>
                    <p className="text-xs text-gray-500">{t('hr_fiscal_defaults_hint')}</p>
                    <form
                        className="space-y-4 rounded-2xl border border-white/10 p-5 bg-[#0f172a]/60"
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (!user?.uid || !institutionId) return;
                            setFiscalSaving(true);
                            void (async () => {
                                try {
                                    await savePayrollSettings(
                                        institutionId,
                                        {
                                            taxRateIpr: parseFloat(fiscalForm.taxRateIpr) || 0,
                                            socialRateEmployee: parseFloat(fiscalForm.socialRateEmployee) || 0,
                                            socialRateEmployer: parseFloat(fiscalForm.socialRateEmployer) || 0,
                                            cnssMaxContributableMonthly:
                                                fiscalForm.cnssMaxContributableMonthly.trim() === ''
                                                    ? null
                                                    : Math.max(0, parseFloat(fiscalForm.cnssMaxContributableMonthly) || 0),
                                        },
                                        user.uid
                                    );
                                } finally {
                                    setFiscalSaving(false);
                                }
                            })();
                        }}
                    >
                        <label className="block text-xs text-gray-500">
                            {t('hr_fiscal_ipr')}
                            <input
                                type="number"
                                step="0.01"
                                min={0}
                                max={100}
                                value={fiscalForm.taxRateIpr}
                                onChange={(e) => setFiscalForm({ ...fiscalForm, taxRateIpr: e.target.value })}
                                className="mt-1 w-full rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white"
                            />
                        </label>
                        <label className="block text-xs text-gray-500">
                            {t('hr_fiscal_cnss_employee')}
                            <input
                                type="number"
                                step="0.01"
                                min={0}
                                max={100}
                                value={fiscalForm.socialRateEmployee}
                                onChange={(e) =>
                                    setFiscalForm({ ...fiscalForm, socialRateEmployee: e.target.value })
                                }
                                className="mt-1 w-full rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white"
                            />
                        </label>
                        <label className="block text-xs text-gray-500">
                            {t('hr_fiscal_cnss_employer')}
                            <input
                                type="number"
                                step="0.01"
                                min={0}
                                max={100}
                                value={fiscalForm.socialRateEmployer}
                                onChange={(e) =>
                                    setFiscalForm({ ...fiscalForm, socialRateEmployer: e.target.value })
                                }
                                className="mt-1 w-full rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white"
                            />
                        </label>
                        <label className="block text-xs text-gray-500">
                            {t('hr_fiscal_ceiling')}
                            <input
                                type="number"
                                step="0.01"
                                min={0}
                                value={fiscalForm.cnssMaxContributableMonthly}
                                onChange={(e) =>
                                    setFiscalForm({ ...fiscalForm, cnssMaxContributableMonthly: e.target.value })
                                }
                                className="mt-1 w-full rounded-xl bg-[#0A192F] border border-white/10 px-3 py-2 text-white"
                            />
                        </label>
                        <p className="text-[11px] text-gray-600">{t('hr_fiscal_ceiling_hint')}</p>
                        <button
                            type="submit"
                            disabled={fiscalSaving}
                            className="w-full py-3 rounded-xl bg-amber-500 text-slate-900 font-black text-xs uppercase disabled:opacity-50"
                        >
                            {t('hr_fiscal_save')}
                        </button>
                    </form>
                </section>
            )}

            {tab === 'access' && owner && (
                <section className="space-y-4">
                    <p className="text-sm text-gray-500">{t('hr_access_help')}</p>
                    {staffList.map((s) => (
                        <div key={s.id} className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-white/10">
                            <span className="text-white font-medium flex-1">{s.name}</span>
                            <select
                                value={staffHrRoles[s.id] || ''}
                                onChange={(e) => void saveStaffHrRole(s.id, e.target.value)}
                                className="rounded-lg bg-[#0A192F] border border-white/10 px-3 py-2 text-white text-sm"
                            >
                                <option value="">{t('hr_no_hr_role')}</option>
                                <option value="hr_manager">{t('hr_role_hr_manager')}</option>
                                <option value="accountant">{t('hr_role_accountant')}</option>
                            </select>
                        </div>
                    ))}
                </section>
            )}

            {deptModal && canHr && (
                <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4">
                    <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#0f172a] p-6 space-y-4">
                        <input
                            value={deptName}
                            onChange={(e) => setDeptName(e.target.value)}
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                            placeholder={t('hr_department_name')}
                        />
                        <div className="flex gap-2">
                            <button type="button" onClick={() => setDeptModal(false)} className="flex-1 py-2 rounded-xl border border-white/10 text-gray-400">
                                {t('cancel')}
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    if (editDept?.id) await updateDepartment(editDept.id, deptName);
                                    else await addDepartment(institutionId, deptName);
                                    setDeptModal(false);
                                }}
                                className="flex-1 py-2 rounded-xl bg-amber-500 text-slate-900 font-bold"
                            >
                                {t('save')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {modalOpen && canHr && (
                <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 overflow-y-auto">
                    <form
                        onSubmit={submitForm}
                        className="w-full max-w-2xl rounded-2xl border border-amber-500/20 bg-[#0f172a] p-6 space-y-3 max-h-[90vh] overflow-y-auto"
                    >
                        <h2 className="text-lg font-bold text-white">{editingId ? t('hr_edit_employee') : t('hr_add_employee')}</h2>
                        <input
                            required
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                            placeholder={t('hr_col_name')}
                            value={form.fullName}
                            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                        />
                        <input
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                            placeholder={t('hr_col_role')}
                            value={form.jobRole}
                            onChange={(e) => setForm({ ...form, jobRole: e.target.value })}
                        />
                        <div className="grid sm:grid-cols-2 gap-3">
                            <input
                                type="email"
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                                placeholder={t('hr_col_email')}
                                value={form.email}
                                onChange={(e) => setForm({ ...form, email: e.target.value })}
                            />
                            <input
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                                placeholder={t('hr_col_phone')}
                                value={form.phone}
                                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                            />
                        </div>
                        <select
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                            value={form.gender}
                            onChange={(e) => setForm({ ...form, gender: e.target.value as '' | 'M' | 'F' })}
                        >
                            <option value="">{t('hr_gender_unknown')}</option>
                            <option value="M">M</option>
                            <option value="F">F</option>
                        </select>
                        <input
                            type="number"
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                            placeholder={t('hr_col_base_salary')}
                            value={form.baseSalaryMonthly || ''}
                            onChange={(e) => setForm({ ...form, baseSalaryMonthly: parseFloat(e.target.value) || 0 })}
                        />
                        <p className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">{t('hr_export_payment_coords')}</p>
                        <input
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            placeholder={t('hr_field_address')}
                            value={form.address}
                            onChange={(e) => setForm({ ...form, address: e.target.value })}
                        />
                        <input
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white text-sm"
                            placeholder={t('hr_field_mobile_money')}
                            value={form.mobileMoneyNumber}
                            onChange={(e) => setForm({ ...form, mobileMoneyNumber: e.target.value })}
                        />
                        <div className="grid sm:grid-cols-2 gap-3">
                            <input
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white font-mono text-sm"
                                placeholder={t('hr_field_iban')}
                                value={form.iban}
                                onChange={(e) => setForm({ ...form, iban: e.target.value })}
                            />
                            <input
                                className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white font-mono text-sm"
                                placeholder={t('hr_field_swift')}
                                value={form.swiftBic}
                                onChange={(e) => setForm({ ...form, swiftBic: e.target.value })}
                            />
                        </div>
                        <input
                            type="date"
                            className="w-full rounded-xl bg-slate-950 border border-white/10 px-4 py-3 text-white"
                            value={form.contractEndDate}
                            onChange={(e) => setForm({ ...form, contractEndDate: e.target.value })}
                        />
                        {editingId &&
                            salaryBaselineRef.current != null &&
                            Math.abs((form.baseSalaryMonthly || 0) - salaryBaselineRef.current) > 0.005 && (
                                <label className="block text-xs text-amber-200/90">
                                    {t('hr_salary_change_note')}
                                    <textarea
                                        value={salaryChangeNote}
                                        onChange={(e) => setSalaryChangeNote(e.target.value)}
                                        rows={2}
                                        placeholder={t('hr_salary_change_note_ph')}
                                        className="mt-1 w-full rounded-xl bg-slate-950 border border-amber-500/30 px-3 py-2 text-white text-sm"
                                    />
                                </label>
                            )}
                        <div className="flex gap-2 pt-4">
                            <button type="button" onClick={() => setModalOpen(false)} className="flex-1 py-3 rounded-xl border border-white/10 text-gray-400">
                                {t('cancel')}
                            </button>
                            <button type="submit" disabled={saving} className="flex-1 py-3 rounded-xl bg-amber-500 text-slate-900 font-black">
                                {t('save')}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
    return (
        <div className="rounded-2xl border border-white/10 bg-[#0f172a]/80 p-5">
            <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">{label}</p>
            <p className="text-2xl font-black text-white mt-1">{value}</p>
            <p className="text-xs text-gray-500 mt-1">{sub}</p>
        </div>
    );
}

function VarInput({
    v,
    onCommit,
    highlight,
}: {
    v: number;
    onCommit: (n: number) => void;
    highlight?: boolean;
}) {
    const [x, setX] = useState(String(v));
    useEffect(() => setX(String(v)), [v]);
    return (
        <input
            type="number"
            className={`w-16 rounded px-1 text-white border ${
                highlight
                    ? 'bg-sky-950/80 border-sky-500/40 ring-1 ring-sky-500/20'
                    : 'bg-[#0A192F] border-white/10'
            }`}
            value={x}
            onChange={(e) => setX(e.target.value)}
            onBlur={() => onCommit(parseFloat(x) || 0)}
        />
    );
}
