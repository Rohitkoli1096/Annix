import type {
  AttendanceRecord,
  ExtraCharge,
  InvoiceRecord,
  MealPlanType,
  MessConfigPublic,
  PaymentRecord,
  PublicUser,
} from '../types.ts';

export interface ExportMonthlyLedgerPdfParams {
  messConfig: MessConfigPublic;
  month: string;
  members: PublicUser[];
  attendance: AttendanceRecord[];
  invoices: InvoiceRecord[];
  extras: ExtraCharge[];
  payments: PaymentRecord[];
  generatedBy?: string;
  memberOnlyId?: string;
}

function formatPdfINR(amount: number): string {
  const rounded = Math.round(amount || 0);
  const absFormatted = new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 0,
  }).format(Math.abs(rounded));
  return rounded < 0 ? `-Rs. ${absFormatted}` : `Rs. ${absFormatted}`;
}

function formatMonthHeading(month: string): string {
  if (!/^\d{4}-\d{2}$/.test(month)) return month || 'Current Month';
  const [y, m] = month.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function formatShortPlan(plan?: MealPlanType): string {
  if (plan === 'LUNCH_ONLY') return 'Lunch';
  if (plan === 'DINNER_ONLY') return 'Dinner';
  return 'Full';
}

function formatShortDateAscii(dateStr: string): string {
  if (!dateStr) return '-';
  const raw = String(dateStr).trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dt = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

interface CombinedMemberLedgerRow {
  memberId: string;
  memberCode: string;
  memberName: string;
  roomOrHostel: string;
  planLabel: string;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  lunchCount: number;
  dinnerCount: number;
  baseFee: number;
  rebateDays: number;
  rebateAmount: number;
  extrasTotal: number;
  carryForwardApplied: number;
  paidTotal: number;
  netPayable: number;
  status: 'PAID' | 'PARTIAL' | 'UNPAID';
}

export async function exportMonthlyLedgerPdf(params: ExportMonthlyLedgerPdfParams): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const autoTable = autoTableModule.default ?? autoTableModule;

  const { messConfig, month, members, attendance, invoices, extras, payments, generatedBy, memberOnlyId } =
    params;

  const monthAttendance = attendance.filter((a) => !month || a.date.startsWith(month));
  const monthInvoices = invoices.filter((inv) => !month || inv.month === month);
  const monthExtras = extras.filter((ex) => !month || ex.month === month);
  const monthPayments = payments.filter((p) => !month || p.month === month);

  const memberMap = new Map<string, PublicUser>();
  for (const m of members) {
    memberMap.set(m.id, m);
  }

  // Collect all member IDs present in either active members, invoices, or attendance for this month
  const idSet = new Set<string>();
  if (memberOnlyId) {
    idSet.add(memberOnlyId);
  } else {
    for (const m of members) {
      if (m.role === 'MEMBER' && m.status !== 'RESIGNED') {
        idSet.add(m.id);
      }
    }
    for (const inv of monthInvoices) {
      idSet.add(inv.memberId);
    }
    for (const att of monthAttendance) {
      idSet.add(att.memberId);
    }
  }

  const rows: CombinedMemberLedgerRow[] = [];
  for (const memberId of idSet) {
    const member = memberMap.get(memberId);
    const inv = monthInvoices.find((i) => i.memberId === memberId);
    const attRecords = monthAttendance.filter((a) => a.memberId === memberId);

    const presentDays = attRecords.filter((a) => a.status === 'PRESENT').length;
    const absentDays = attRecords.filter((a) => a.status === 'ABSENT').length;
    const leaveDays = attRecords.filter((a) => a.status === 'ON_LEAVE').length;
    const lunchCount = attRecords.filter((a) => Boolean(a.lunchCheckIn)).length;
    const dinnerCount = attRecords.filter((a) => Boolean(a.dinnerCheckIn)).length;

    const baseFee = inv?.baseFee ?? member?.monthlyBaseFee ?? 0;
    const rebateDays = inv?.rebateDays ?? 0;
    const rebateAmount = inv?.rebateAmount ?? 0;
    const extrasTotal =
      inv?.extrasTotal ??
      monthExtras.filter((e) => e.memberId === memberId).reduce((sum, e) => sum + e.amount, 0);
    const carryForwardApplied = inv?.carryForwardApplied ?? 0;
    const paidTotal =
      inv?.paidTotal ??
      monthPayments
        .filter((p) => p.memberId === memberId && p.status === 'VERIFIED')
        .reduce((sum, p) => sum + p.amount, 0);
    const netPayable =
      inv?.netPayable ?? Math.max(0, baseFee - rebateAmount + extrasTotal - carryForwardApplied - paidTotal);
    const status: 'PAID' | 'PARTIAL' | 'UNPAID' =
      inv?.status ?? (netPayable <= 0 ? 'PAID' : paidTotal > 0 ? 'PARTIAL' : 'UNPAID');

    rows.push({
      memberId,
      memberCode: member?.memberCode || '-',
      memberName: member?.name || inv?.memberName || memberId,
      roomOrHostel: member?.roomOrHostel || '',
      planLabel: formatShortPlan(member?.mealPlanType),
      presentDays,
      absentDays,
      leaveDays,
      lunchCount,
      dinnerCount,
      baseFee,
      rebateDays,
      rebateAmount,
      extrasTotal,
      carryForwardApplied,
      paidTotal,
      netPayable,
      status,
    });
  }

  rows.sort((a, b) => a.memberCode.localeCompare(b.memberCode) || a.memberName.localeCompare(b.memberName));

  // Aggregate metrics
  const sumPresent = rows.reduce((s, r) => s + r.presentDays, 0);
  const sumAbsent = rows.reduce((s, r) => s + r.absentDays, 0);
  const sumLeave = rows.reduce((s, r) => s + r.leaveDays, 0);
  const sumLunch = rows.reduce((s, r) => s + r.lunchCount, 0);
  const sumDinner = rows.reduce((s, r) => s + r.dinnerCount, 0);
  const sumBase = rows.reduce((s, r) => s + r.baseFee, 0);
  const sumRebateDays = rows.reduce((s, r) => s + r.rebateDays, 0);
  const sumRebateAmt = rows.reduce((s, r) => s + r.rebateAmount, 0);
  const sumExtras = rows.reduce((s, r) => s + r.extrasTotal, 0);
  const sumCarry = rows.reduce((s, r) => s + r.carryForwardApplied, 0);
  const sumPaid = rows.reduce((s, r) => s + r.paidTotal, 0);
  const sumNetDue = rows.reduce((s, r) => s + r.netPayable, 0);

  const filteredPayments = memberOnlyId
    ? monthPayments.filter((p) => p.memberId === memberOnlyId)
    : monthPayments;
  const filteredExtras = memberOnlyId
    ? monthExtras.filter((e) => e.memberId === memberOnlyId)
    : monthExtras;

  const verifiedCount = filteredPayments.filter((p) => p.status === 'VERIFIED').length;
  const paidMembersCount = rows.filter((r) => r.status === 'PAID').length;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const istStamp = new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

  const monthHeading = formatMonthHeading(month);

  // Header Brand Banner
  doc.setFillColor(27, 94, 58); // #1B5E3A Annix Forest Green
  doc.rect(0, 0, pageWidth, 25, 'F');
  doc.setFillColor(249, 110, 42); // #F96E2A Terracotta accent strip
  doc.rect(0, 25, pageWidth, 1.3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text((messConfig.name || 'Annix Mess').toUpperCase(), marginX, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(220, 252, 231);
  doc.text(
    memberOnlyId
      ? 'PERSONAL MONTHLY ATTENDANCE & MEAL BILLING STATEMENT'
      : 'MONTHLY ATTENDANCE & MEAL BILLING LEDGER',
    marginX,
    17
  );

  doc.setFontSize(8);
  doc.setTextColor(209, 250, 229);
  const ruleText = messConfig.rebateRules.enabled
    ? `Billing: ${messConfig.rebateRules.billingModel}  |  Rebate Rule: >= ${messConfig.rebateRules.minContinuousAbsentDays} continuous absent days`
    : `Billing: ${messConfig.rebateRules.billingModel}  |  Rebate Rule: Disabled`;
  doc.text(ruleText, marginX, 22);

  // Right-side header block
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(monthHeading.toUpperCase(), pageWidth - marginX, 11, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(220, 252, 231);
  doc.text(`Period Code: ${month}  |  Generated: ${istStamp} IST`, pageWidth - marginX, 17, {
    align: 'right',
  });
  if (generatedBy) {
    doc.text(`Prepared by: ${generatedBy}`, pageWidth - marginX, 22, { align: 'right' });
  }

  // Executive KPI Summary Strip (4 Cards)
  const kpiY = 30.5;
  const kpiGap = 3.5;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 18;

  const kpis = [
    {
      label: memberOnlyId ? 'ATTENDANCE DAYS' : 'ACTIVE ROSTER & SHIFTS',
      value: memberOnlyId ? `${sumPresent} Present Days` : `${rows.length} Members`,
      sub: `Lunch: ${sumLunch}  |  Dinner: ${sumDinner}  |  Leave: ${sumLeave}d`,
      accent: [27, 94, 58] as [number, number, number],
    },
    {
      label: 'GROSS BASE & REBATE',
      value: formatPdfINR(sumBase + sumExtras - sumCarry),
      sub: `Rebate: -${formatPdfINR(sumRebateAmt)} (${sumRebateDays}d)  |  Extras: ${formatPdfINR(sumExtras)}`,
      accent: [20, 71, 43] as [number, number, number],
    },
    {
      label: 'VERIFIED COLLECTED',
      value: formatPdfINR(sumPaid),
      sub: `${verifiedCount} verified receipt(s)  |  ${paidMembersCount}/${rows.length} settled`,
      accent: [22, 101, 52] as [number, number, number],
    },
    {
      label: 'OUTSTANDING NET DUE',
      value: formatPdfINR(sumNetDue),
      sub: sumNetDue <= 0 ? 'All dues settled for period' : `${rows.length - paidMembersCount} member(s) pending`,
      accent: sumNetDue > 0 ? ([249, 110, 42] as [number, number, number]) : ([27, 94, 58] as [number, number, number]),
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (kpiW + kpiGap);
    doc.setFillColor(247, 250, 248);
    doc.setDrawColor(219, 228, 223);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, kpiY, kpiW, kpiH, 2, 2, 'FD');

    // Left accent stripe
    doc.setFillColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.rect(x, kpiY + 2, 1.1, kpiH - 4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, x + 3.5, kpiY + 4.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, x + 3.5, kpiY + 10.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, x + 3.5, kpiY + 15.3);
  });

  // Section 1 Heading
  let cursorY = kpiY + kpiH + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 71, 43);
  doc.text('1. Combined Monthly Attendance & Meal Billing Ledger', marginX, cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Showing ${rows.length} account(s) for ${monthHeading}`, pageWidth - marginX, cursorY, {
    align: 'right',
  });

  const ledgerBody = rows.map((r) => [
    r.memberCode,
    r.roomOrHostel ? `${r.memberName}\n(${r.roomOrHostel})` : r.memberName,
    r.planLabel,
    String(r.presentDays),
    String(r.absentDays),
    String(r.leaveDays),
    String(r.lunchCount),
    String(r.dinnerCount),
    formatPdfINR(r.baseFee),
    r.rebateAmount > 0 ? `-${formatPdfINR(r.rebateAmount)} (${r.rebateDays}d)` : 'Rs. 0',
    formatPdfINR(r.extrasTotal),
    r.carryForwardApplied > 0 ? `-${formatPdfINR(r.carryForwardApplied)}` : 'Rs. 0',
    formatPdfINR(r.paidTotal),
    formatPdfINR(r.netPayable),
    r.status,
  ]);

  const ledgerFoot =
    rows.length > 0
      ? [
          [
            'TOTAL',
            `${rows.length} Member(s)`,
            '',
            String(sumPresent),
            String(sumAbsent),
            String(sumLeave),
            String(sumLunch),
            String(sumDinner),
            formatPdfINR(sumBase),
            sumRebateAmt > 0 ? `-${formatPdfINR(sumRebateAmt)} (${sumRebateDays}d)` : 'Rs. 0',
            formatPdfINR(sumExtras),
            sumCarry > 0 ? `-${formatPdfINR(sumCarry)}` : 'Rs. 0',
            formatPdfINR(sumPaid),
            formatPdfINR(sumNetDue),
            '',
          ],
        ]
      : [];

  autoTable(doc, {
    startY: cursorY + 2.5,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [
      [
        'Pass ID',
        'Member',
        'Plan',
        'Pres',
        'Abs',
        'Leave',
        'Lunch',
        'Dinner',
        'Base Fee',
        'Rebate',
        'Extras',
        'Carry Fwd',
        'Paid',
        'Net Due',
        'Status',
      ],
    ],
    body:
      ledgerBody.length > 0
        ? ledgerBody
        : [['-', 'No member ledger records found for this period', '-', '0', '0', '0', '0', '0', 'Rs. 0', 'Rs. 0', 'Rs. 0', 'Rs. 0', 'Rs. 0', 'Rs. 0', '-']],
    foot: ledgerFoot,
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 2.2, right: 2, bottom: 2.2, left: 2 },
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [20, 71, 43],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    footStyles: {
      fillColor: [232, 245, 233],
      textColor: [27, 94, 58],
      fontStyle: 'bold',
      fontSize: 7.8,
      lineColor: [27, 94, 58],
      lineWidth: 0.35,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 16, fontStyle: 'bold', textColor: [27, 94, 58] },
      1: { cellWidth: 40 },
      2: { cellWidth: 13 },
      3: { cellWidth: 11, halign: 'right' },
      4: { cellWidth: 11, halign: 'right' },
      5: { cellWidth: 12, halign: 'right' },
      6: { cellWidth: 12, halign: 'right' },
      7: { cellWidth: 12, halign: 'right' },
      8: { cellWidth: 20, halign: 'right' },
      9: { cellWidth: 25, halign: 'right' },
      10: { cellWidth: 18, halign: 'right' },
      11: { cellWidth: 18, halign: 'right' },
      12: { cellWidth: 20, halign: 'right' },
      13: { cellWidth: 21, halign: 'right', fontStyle: 'bold' },
      14: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      // Align numeric headers right
      if (hookData.section === 'head' || hookData.section === 'foot') {
        if (hookData.column.index >= 3 && hookData.column.index <= 13) {
          hookData.cell.styles.halign = 'right';
        }
        if (hookData.column.index === 14) {
          hookData.cell.styles.halign = 'center';
        }
      }
      // Color-code Status column in body
      if (hookData.section === 'body' && hookData.column.index === 14) {
        const val = String(hookData.cell.raw || '').toUpperCase();
        if (val === 'PAID') {
          hookData.cell.styles.fillColor = [220, 252, 231];
          hookData.cell.styles.textColor = [22, 101, 52];
        } else if (val === 'PARTIAL') {
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [146, 64, 14];
        } else if (val === 'UNPAID') {
          hookData.cell.styles.fillColor = [254, 226, 226];
          hookData.cell.styles.textColor = [153, 27, 27];
        }
      }
    },
  });

  // Section 2: Payment Receipts Log
  const lastTableEndY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;
  let nextY = lastTableEndY + 9;
  if (nextY > pageHeight - 38) {
    doc.addPage();
    nextY = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(20, 71, 43);
  doc.text(`2. Payment Receipts & Verification Log (${monthHeading})`, marginX, nextY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`${filteredPayments.length} payment record(s)`, pageWidth - marginX, nextY, { align: 'right' });

  const totalPaymentsAmount = filteredPayments
    .filter((p) => p.status !== 'REJECTED')
    .reduce((s, p) => s + p.amount, 0);

  autoTable(doc, {
    startY: nextY + 2.5,
    margin: { left: marginX, right: marginX, bottom: 16 },
    head: [['Receipt No', 'Member', 'Method', 'Reference / UTR', 'Date', 'Amount', 'Status']],
    body:
      filteredPayments.length > 0
        ? filteredPayments.map((p) => {
            const member = memberMap.get(p.memberId);
            return [
              p.receiptNumber || '-',
              member ? `${member.name} (${member.memberCode})` : p.memberName || p.memberId,
              p.method.replace(/_/g, ' '),
              p.utrOrRef || p.razorpayPaymentId || '-',
              formatShortDateAscii(p.createdAt),
              formatPdfINR(p.amount),
              p.status.replace(/_/g, ' '),
            ];
          })
        : [['-', 'No payments or receipts logged for this month', '-', '-', '-', 'Rs. 0', '-']],
    foot:
      filteredPayments.length > 0
        ? [['TOTAL (NON-REJECTED)', `${filteredPayments.length} receipt(s)`, '', '', '', formatPdfINR(totalPaymentsAmount), '']]
        : [],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [20, 71, 43],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [232, 245, 233],
      textColor: [27, 94, 58],
      fontStyle: 'bold',
      lineColor: [27, 94, 58],
      lineWidth: 0.35,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 42, fontStyle: 'bold', textColor: [27, 94, 58] },
      1: { cellWidth: 66 },
      2: { cellWidth: 28 },
      3: { cellWidth: 52 },
      4: { cellWidth: 28 },
      5: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 29, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if ((hookData.section === 'head' || hookData.section === 'foot') && hookData.column.index === 5) {
        hookData.cell.styles.halign = 'right';
      }
      if ((hookData.section === 'head' || hookData.section === 'foot') && hookData.column.index === 6) {
        hookData.cell.styles.halign = 'center';
      }
      if (hookData.section === 'body' && hookData.column.index === 6) {
        const val = String(hookData.cell.raw || '').toUpperCase();
        if (val === 'VERIFIED') {
          hookData.cell.styles.fillColor = [220, 252, 231];
          hookData.cell.styles.textColor = [22, 101, 52];
        } else if (val.includes('PENDING')) {
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [146, 64, 14];
        } else if (val === 'REJECTED') {
          hookData.cell.styles.fillColor = [254, 226, 226];
          hookData.cell.styles.textColor = [153, 27, 27];
        }
      }
    },
  });

  // Section 3: Extra Meal / Guest Plate Charges (only if present)
  if (filteredExtras.length > 0) {
    const payEndY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;
    let extraY = payEndY + 9;
    if (extraY > pageHeight - 36) {
      doc.addPage();
      extraY = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(20, 71, 43);
    doc.text(`3. Extra Charges & Guest Plates (${monthHeading})`, marginX, extraY);

    autoTable(doc, {
      startY: extraY + 2.5,
      margin: { left: marginX, right: marginX, bottom: 16 },
      head: [['Date', 'Member', 'Description', 'Logged By', 'Amount']],
      body: filteredExtras.map((ex) => {
        const member = memberMap.get(ex.memberId);
        return [
          formatShortDateAscii(ex.date),
          member ? `${member.name} (${member.memberCode})` : ex.memberId,
          ex.description,
          ex.createdBy || 'Admin',
          formatPdfINR(ex.amount),
        ];
      }),
      foot: [
        [
          'TOTAL EXTRAS',
          `${filteredExtras.length} item(s)`,
          '',
          '',
          formatPdfINR(filteredExtras.reduce((s, e) => s + e.amount, 0)),
        ],
      ],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.8,
        cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
        textColor: [15, 23, 42],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [20, 71, 43],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [232, 245, 233],
        textColor: [27, 94, 58],
        fontStyle: 'bold',
        lineColor: [27, 94, 58],
        lineWidth: 0.35,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 28 },
        1: { cellWidth: 65 },
        2: { cellWidth: 112 },
        3: { cellWidth: 40 },
        4: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        if ((hookData.section === 'head' || hookData.section === 'foot') && hookData.column.index === 4) {
          hookData.cell.styles.halign = 'right';
        }
      },
    });
  }

  // Page Footers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${messConfig.name} · Official Monthly Attendance & Meal Billing Ledger`, marginX, pageHeight - 6.8);
    doc.text(`Generated ${istStamp} IST`, pageWidth / 2, pageHeight - 6.8, { align: 'center' });
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 6.8, { align: 'right' });
  }

  const safeSlug = (messConfig.name || 'annix')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const suffix = memberOnlyId ? `statement_${month}` : `attendance_billing_ledger_${month}`;
  doc.save(`${safeSlug}_${suffix}.pdf`);
}
