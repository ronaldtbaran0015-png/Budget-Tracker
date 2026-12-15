import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Category, CurrencyCode, Transaction } from '../types/finance';
import { formatDateTime, formatShortDate, sanitizeCsvCell, toMonthKey } from '../utils/format';

export function formatPdfCurrency(amount: number, currency: CurrencyCode = 'USD'): string {
  const zeroDecimal = currency === 'JPY';
  const formattedNumber = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: zeroDecimal ? 0 : 2,
    maximumFractionDigits: zeroDecimal ? 0 : 2,
  }).format(Math.abs(amount));
  const prefix = amount < 0 ? '-' : '';
  const symbolMap: Record<CurrencyCode, string> = {
    USD: '$',
    EUR: 'EUR ',
    GBP: 'GBP ',
    CAD: 'CA$',
    AUD: 'A$',
    JPY: 'JPY ',
    PHP: 'PHP ',
  };
  return `${prefix}${symbolMap[currency] ?? `${currency} `}${formattedNumber}`;
}

export function getAvailableMonths(transactions: Transaction[]): string[] {
  const set = new Set<string>([toMonthKey()]);
  for (const tx of transactions) {
    const d = new Date(tx.occurredAt);
    if (!Number.isNaN(d.getTime())) {
      set.add(toMonthKey(d));
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return monthKey;
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(y, m - 1, 1));
}

export function exportTransactionsCsv(params: {
  transactions: Transaction[];
  categories: Category[];
  periodSlug?: string;
  filename?: string;
}): void {
  const { transactions, categories, periodSlug, filename } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const headers = ['Date', 'Time', 'Title', 'Type', 'Category', 'Amount', 'Currency', 'Notes', 'Sync Status'];
  const rows = transactions.map((tx) => {
    const d = new Date(tx.occurredAt);
    const timeLabel = Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    return [
      sanitizeCsvCell(formatShortDate(tx.occurredAt)),
      sanitizeCsvCell(timeLabel),
      sanitizeCsvCell(tx.title),
      sanitizeCsvCell(tx.type),
      sanitizeCsvCell(tx.categoryId ? catMap.get(tx.categoryId) ?? 'Uncategorized' : 'Uncategorized'),
      sanitizeCsvCell(tx.type === 'expense' ? -tx.amount : tx.amount),
      sanitizeCsvCell(tx.currency),
      sanitizeCsvCell(tx.notes),
      sanitizeCsvCell(tx.syncState),
    ];
  });

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  const slug = periodSlug ? periodSlug.toLowerCase().replace(/[^a-z0-9-]+/g, '-') : stamp;
  link.href = url;
  link.download = filename ?? `pennywise-ledger-${slug}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportFinancialPdfReport(params: {
  transactions: Transaction[];
  categories: Category[];
  currency: CurrencyCode;
  periodLabel: string;
  periodSlug?: string;
  userName: string;
}): void {
  const { transactions, categories, currency, periodLabel, periodSlug, userName } = params;
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);
  const totalExpenses = transactions
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);
  const netSavings = totalIncome - totalExpenses;
  const savingsRate = totalIncome > 0 ? ((netSavings / totalIncome) * 100).toFixed(1) : '0.0';

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });

  // Deep Navy Header Band
  doc.setFillColor(11, 22, 44);
  doc.rect(0, 0, 595, 92, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.text('PennyWise Financial Statement & Ledger', 40, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208);
  doc.text(
    `Account: ${userName}   |   Period: ${periodLabel}   |   Generated: ${formatShortDate(new Date().toISOString())}`,
    40,
    64
  );

  // Summary KPI Row
  const kpis = [
    { label: 'Total Income', value: formatPdfCurrency(totalIncome, currency) },
    { label: 'Total Expenses', value: formatPdfCurrency(totalExpenses, currency) },
    { label: 'Net Savings', value: formatPdfCurrency(netSavings, currency) },
    { label: 'Savings Rate', value: `${savingsRate}%` },
  ];

  kpis.forEach((kpi, i) => {
    const x = 40 + i * 130;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, 110, 120, 54, 6, 6, 'FD');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(9);
    doc.text(kpi.label, x + 10, 128);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(kpi.value, x + 10, 148);
    doc.setFont('helvetica', 'normal');
  });

  // Category Breakdown Summary
  const categoryAgg = new Map<string, { name: string; type: string; count: number; total: number }>();
  for (const tx of transactions) {
    const cat = tx.categoryId ? catMap.get(tx.categoryId) : null;
    const key = `${cat?.id ?? 'uncat'}::${tx.type}`;
    const existing = categoryAgg.get(key) ?? {
      name: cat?.name ?? 'Uncategorized',
      type: tx.type === 'income' ? 'Income' : 'Expense',
      count: 0,
      total: 0,
    };
    existing.count += 1;
    existing.total += tx.amount;
    categoryAgg.set(key, existing);
  }

  let ledgerStartY = 186;
  const summaryRows = Array.from(categoryAgg.values())
    .sort((a, b) => b.total - a.total)
    .map((row) => [
      row.name,
      row.type,
      String(row.count),
      formatPdfCurrency(row.total, currency),
    ]);

  if (summaryRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('Category Summary', 40, 184);

    autoTable(doc, {
      startY: 192,
      head: [['Category', 'Type', 'Entries', 'Total']],
      body: summaryRows,
      theme: 'striped',
      headStyles: {
        fillColor: [15, 118, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: {
        fontSize: 8,
        textColor: [30, 41, 59],
      },
      columnStyles: {
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
      },
      margin: { left: 40, right: 40 },
    });

    const lastAutoTable = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    ledgerStartY = (lastAutoTable?.finalY ?? 240) + 24;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ledger Transactions (${transactions.length})`, 40, ledgerStartY - 8);

  // Transactions Table
  const tableRows = transactions.map((tx) => {
    const cat = tx.categoryId ? catMap.get(tx.categoryId) : null;
    return [
      formatDateTime(tx.occurredAt),
      tx.title,
      cat?.name ?? 'Uncategorized',
      tx.notes || '-',
      tx.type === 'income' ? 'Income' : 'Expense',
      `${tx.type === 'income' ? '+' : '-'}${formatPdfCurrency(tx.amount, tx.currency)}`,
    ];
  });

  autoTable(doc, {
    startY: ledgerStartY,
    head: [['Date & Time', 'Description', 'Category', 'Notes', 'Type', 'Amount']],
    body: tableRows.length > 0 ? tableRows : [['-', 'No transactions in selected period', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [11, 22, 44],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      3: { cellWidth: 110 },
      5: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 40, right: 40 },
  });

  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `PennyWise Personal Ledger  ·  ${periodLabel}  ·  Page ${i} of ${pageCount}`,
      40,
      doc.internal.pageSize.getHeight() - 24
    );
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const slug = periodSlug ? periodSlug.toLowerCase().replace(/[^a-z0-9-]+/g, '-') : stamp;
  doc.save(`pennywise-ledger-${slug}.pdf`);
}
