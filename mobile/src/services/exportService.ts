import * as FileSystem from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { MobileCategory, MobileTransaction } from '../db/sqlite';

export async function exportMobileCsv(transactions: MobileTransaction[], categories: MobileCategory[]) {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const lines = [
    ['Date', 'Title', 'Type', 'Category', 'Amount', 'Currency', 'Notes'].join(','),
    ...transactions.map((t) =>
      [
        escape(t.occurred_at.slice(0, 10)),
        escape(t.title),
        escape(t.type),
        escape(t.category_id ? catMap.get(t.category_id) ?? 'Uncategorized' : 'Uncategorized'),
        escape(t.type === 'expense' ? -t.amount : t.amount),
        escape(t.currency),
        escape(t.notes),
      ].join(',')
    ),
  ];

  const uri = `${FileSystem.documentDirectory}pennywise-ledger.csv`;
  await FileSystem.writeAsStringAsync(uri, '\uFEFF' + lines.join('\r\n'));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'text/csv' });
  }
}

export async function exportMobilePdf(transactions: MobileTransaction[], categories: MobileCategory[]) {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const rowsHtml = transactions
    .map(
      (t) => `
      <tr>
        <td>${t.occurred_at.slice(0, 10)}</td>
        <td>${t.title}</td>
        <td>${t.category_id ? catMap.get(t.category_id) ?? 'Uncategorized' : 'Uncategorized'}</td>
        <td style="text-align:right;color:${t.type === 'income' ? '#059669' : '#0F172A'}">
          ${t.type === 'income' ? '+' : '-'}${t.amount.toFixed(2)} ${t.currency}
        </td>
      </tr>`
    )
    .join('');

  const html = `
    <html>
      <body style="font-family: sans-serif; padding: 24px; color: #0F172A;">
        <div style="background:#0B162C;color:#FFFFFF;padding:20px;border-radius:12px;margin-bottom:20px;">
          <h1 style="margin:0;font-size:20px;">PennyWise Financial Report</h1>
          <p style="margin:6px 0 0;color:#A7F3D0;font-size:12px;">Generated ${new Date().toLocaleDateString()}</p>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="border-bottom:2px solid #CBD5E1;text-align:left;">
              <th style="padding:8px 0;">Date</th>
              <th>Title</th>
              <th>Category</th>
              <th style="text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </body>
    </html>`;

  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf' });
  }
}
