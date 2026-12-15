import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Category, CurrencyCode, Transaction } from '../types/finance';
import { formatCurrency, formatShortDate, sanitizeCsvCell } from '../utils/format';

export function exportTransactionsCsv(params: {
  transactions: Transaction[];
  categories: Category[];
  filename?: string;
}): void {
  const { transactions, categories, filename } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const headers = ['Date', 'Title', 'Type', 'Category', 'Amount', 'Currency', 'Notes', 'Sync Status'];
  const rows = transactions.map((tx) => [
    sanitizeCsvCell(formatShortDate(tx.occurredAt)),
    sanitizeCsvCell(tx.title),
    sanitizeCsvCell(tx.type),
    sanitizeCsvCell(tx.categoryId ? catMap.get(tx.categoryId) ?? 'Uncategorized' : 'Uncategorized'),
    sanitizeCsvCell(tx.type === 'expense' ? -tx.amount : tx.amount),
    sanitizeCsvCell(tx.currency),
    sanitizeCsvCell(tx.notes),
    sanitizeCsvCell(tx.syncState),
  ]);

  const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = filename ?? `pennywise-transactions-${stamp}.csv`;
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
  userName: string;
}): void {
  const { transactions, categories, currency, periodLabel, userName } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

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
  doc.setFontSize(20);
  doc.text('PennyWise Financial Statement', 40, 42);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208);
  doc.text(`Account: ${userName}   |   Period: ${periodLabel}   |   Generated: ${formatShortDate(new Date().toISOString())}`, 40, 64);

  // Summary KPI Row
  const kpis = [
    { label: 'Total Income', value: formatCurrency(totalIncome, currency) },
    { label: 'Total Expenses', value: formatCurrency(totalExpenses, currency) },
    { label: 'Net Savings', value: formatCurrency(netSavings, currency) },
    { label: 'Savings Rate', value: `${savingsRate}%` },
  ];

  kpis.forEach((kpi, i) => {
    const x = 40 + i * 130;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, 112, 120, 54, 6, 6, 'FD');
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(9);
    doc.text(kpi.label, x + 10, 130);
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text(kpi.value, x + 10, 150);
    doc.setFont('helvetica', 'normal');
  });

  // Transactions Table
  const tableRows = transactions.map((tx) => [
    formatShortDate(tx.occurredAt),
    tx.title,
    tx.categoryId ? catMap.get(tx.categoryId) ?? 'Uncategorized' : 'Uncategorized',
    tx.type === 'income' ? 'Income' : 'Expense',
    `${tx.type === 'income' ? '+' : '-'}${formatCurrency(tx.amount, tx.currency)}`,
  ]);

  autoTable(doc, {
    startY: 186,
    head: [['Date', 'Description', 'Category', 'Type', 'Amount']],
    body: tableRows.length > 0 ? tableRows : [['-', 'No transactions in selected period', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [11, 22, 44],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 9,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: 40, right: 40 },
  });

  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`pennywise-report-${stamp}.pdf`);
}
