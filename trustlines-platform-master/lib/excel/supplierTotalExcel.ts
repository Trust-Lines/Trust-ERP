import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import {
  ISSUE_LABEL, SOURCES, SOURCE_LABEL, isEmptyVendor, type Money, type SupplierTotals,
} from '@/lib/suppliers/supplierTotal';
import { XLSX_MIME, fillBg } from './excelStyles';

// Supplier Total → Export Excel. Sheet 1 keeps the Trust System's layout the accountants know
// (A label, B–C Production, E–F Payments, H–I Remaining, K–L Future, gap columns between, the same
// block colours); Trust Stock is a fourth row where a vendor has stock. Sheet 2 is the CHECK list
// (GM 2026-12-30: "Excel'e ikinci sayfa"). Same numbers as the screen: one calculation.
const BLOCKS: { title: string; col: number; argb: string; keys: [keyof Money, keyof Money]; heads: [string, string] }[] = [
  { title: 'PRODUCTION PRICE', col: 2, argb: 'FF4472C4', keys: ['productionUsd', 'productionTl'], heads: ['PF / USD', 'PF / TL'] },
  { title: 'PAYMENTS', col: 5, argb: 'FFD4AF37', keys: ['paidUsd', 'paidTl'], heads: ['Paid / USD', 'Paid / TL'] },
  { title: 'REMAINING', col: 8, argb: 'FF92400E', keys: ['remainingUsd', 'remainingTl'], heads: ['USD', 'TL'] },
  { title: 'FUTURE', col: 11, argb: 'FF78350F', keys: ['futureUsd', 'futureTl'], heads: ['USD', 'TL'] },
];
const USD_FMT = '"$"#,##0.00;[Red]-"$"#,##0.00;"-"';
const TL_FMT = '"₺"#,##0.00;[Red]-"₺"#,##0.00;"-"';
const WHITE_BOLD: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' } };

function band(ws: ExcelJS.Worksheet, r: number, argb: string, label: string) {
  const row = ws.getRow(r);
  row.getCell(1).value = label;
  for (const c of [1, ...BLOCKS.flatMap(b => [b.col, b.col + 1])]) {
    row.getCell(c).fill = fillBg(argb);
    row.getCell(c).font = WHITE_BOLD;
  }
}

function moneyRow(ws: ExcelJS.Worksheet, r: number, label: string, m: Money, style?: { argb: string }) {
  const row = ws.getRow(r);
  row.getCell(1).value = label;
  for (const b of BLOCKS) {
    b.keys.forEach((k, i) => {
      const cell = row.getCell(b.col + i);
      cell.value = Math.round(m[k] * 100) / 100;
      cell.numFmt = i === 0 ? USD_FMT : TL_FMT;
    });
  }
  if (style) {
    for (const c of [1, ...BLOCKS.flatMap(b => [b.col, b.col + 1])]) {
      row.getCell(c).fill = fillBg(style.argb);
      row.getCell(c).font = WHITE_BOLD;
    }
  }
}

export function supplierTotalWorkbook(data: SupplierTotals, includeEmpty: boolean): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Supplier Total', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.getColumn(1).width = 28;
  for (const b of BLOCKS) { ws.getColumn(b.col).width = 16; ws.getColumn(b.col + 1).width = 16; }
  for (const gap of [4, 7, 10]) ws.getColumn(gap).width = 3;

  const head = ws.getRow(1);
  for (const b of BLOCKS) {
    ws.mergeCells(1, b.col, 1, b.col + 1);
    const cell = head.getCell(b.col);
    cell.value = b.title;
    cell.fill = fillBg(b.argb);
    cell.font = WHITE_BOLD;
    cell.alignment = { horizontal: 'center' };
  }

  let r = 2;
  for (const v of data.vendors) {
    if (!includeEmpty && isEmptyVendor(v)) continue;
    band(ws, r++, 'FF4B5563', v.code ? `${v.code} - ${v.name}` : v.name);
    const sub = ws.getRow(r++);
    for (const b of BLOCKS) b.heads.forEach((h, i) => {
      const cell = sub.getCell(b.col + i);
      cell.value = h; cell.fill = fillBg('FF374151'); cell.font = WHITE_BOLD; cell.alignment = { horizontal: 'right' };
    });
    sub.getCell(1).fill = fillBg('FF374151');
    for (const s of SOURCES) {
      if (s === 'ST' && !v.rows.ST) continue;   // Trust Stock only where the vendor has stock
      const m = v.rows[s] ?? { productionUsd: 0, productionTl: 0, paidUsd: 0, paidTl: 0, remainingUsd: 0, remainingTl: 0, futureUsd: 0, futureTl: 0 };
      moneyRow(ws, r++, SOURCE_LABEL[s], m);
    }
    moneyRow(ws, r++, 'TOTAL', v.total, { argb: 'FF1E293B' });
    r++;
  }
  moneyRow(ws, r, 'GRAND TOTAL', data.grand, { argb: 'FF111827' });

  // ── CHECK ──
  const cs = wb.addWorksheet('Check', { views: [{ state: 'frozen', ySplit: 1 }] });
  cs.columns = [
    { header: 'Problem', width: 30 }, { header: 'Page', width: 16 }, { header: 'Project', width: 14 }, { header: 'PF Code', width: 22 },
    { header: 'Supplier', width: 30 }, { header: 'Currency', width: 10 }, { header: 'Price', width: 16 }, { header: 'Paid', width: 16 },
    { header: 'Difference', width: 16 }, { header: 'Payment rule', width: 22 },
  ];
  cs.getRow(1).eachCell(c => { c.fill = fillBg('FF374151'); c.font = WHITE_BOLD; });
  const vendorName = new Map(data.vendors.map(v => [v.id, v.code ? `${v.code} - ${v.name}` : v.name]));
  for (const x of data.issues) {
    const rule = x.kind === 'RULE_UNREADABLE';
    const row = cs.addRow([
      ISSUE_LABEL[x.kind](x.currency), SOURCE_LABEL[x.source], x.ref ?? '', x.pfCode ?? '', vendorName.get(x.vendorId) ?? '',
      x.currency ?? '', rule ? null : x.price, rule ? null : x.paid, rule ? null : Math.round((x.paid - x.price) * 100) / 100, x.rule ?? '',
    ]);
    const fmt = x.currency === 'TL' ? TL_FMT : USD_FMT;
    for (const c of [7, 8, 9]) row.getCell(c).numFmt = fmt;
  }
  if (data.issues.length === 0) cs.addRow(['All payments fit their prices']);
  return wb;
}

export async function downloadSupplierTotalExcel(data: SupplierTotals, includeEmpty: boolean): Promise<void> {
  const buffer = await supplierTotalWorkbook(data, includeEmpty).xlsx.writeBuffer();
  const d = new Date();
  const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  saveAs(new Blob([buffer], { type: XLSX_MIME }), `Supplier_Total_${day}.xlsx`);
}
