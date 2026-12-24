import React from 'react';
import { Document, Page, View, Text, StyleSheet } from '@react-pdf/renderer';

// Dashboard → Print: the board as a PROJECTS PROGRESS sheet — one column per board column (branch
// or PM) side by side, each with the picked stages stacked as small tables, in the board's own
// colours. A3 landscape by default. Built in the browser from the cards the board shows now.

export const REPORT_FIELDS = [
  { key: 'no', label: '#', weight: 0.9 },
  { key: 'title', label: 'Client', weight: 1.7 },
  { key: 'address', label: 'Address', weight: 2 },
  { key: 'types', label: 'Types', weight: 1.5 },
  { key: 'branch', label: 'Br.', weight: 0.5 },
  { key: 'since', label: 'Since', weight: 1.4 },
  { key: 'install', label: 'Install', weight: 1.4 },
  { key: 'toTrust', label: 'To Trust', weight: 1 },
  { key: 'trustPm', label: 'Trust PM', weight: 1.1 },
  { key: 'tlinesPm', label: 'T-Lines PM', weight: 1.1 },
  { key: 'statuses', label: 'Status', weight: 2 },
  { key: 'deadline', label: 'Deadline', weight: 1 },
  { key: 'note', label: 'Note', weight: 1.6 },
] as const;

export type ReportFieldKey = typeof REPORT_FIELDS[number]['key'];
export type ReportRow = Record<ReportFieldKey, string> & { hold: boolean; late: boolean };
export interface ReportStage { key: string; label: string; bg: string; fg: string }
export interface ReportColumn { name: string; sub: string; color: string; sections: Record<string, ReportRow[]> }
export type ReportPaper = 'A3-landscape' | 'A3-portrait' | 'A4-landscape';

export interface BoardReportProps {
  title: string;
  subtitle: string;
  printedAt: string;
  fields: ReportFieldKey[];
  stages: ReportStage[];
  columns: ReportColumn[];
  paper: ReportPaper;
}

const INK = '#1f2a3d';
const MUTED = '#5f6b7d';
const LINE = '#d2d7e0';

const s = StyleSheet.create({
  page: { paddingTop: 20, paddingBottom: 26, paddingHorizontal: 18, fontFamily: 'Helvetica', fontSize: 6.5, color: INK },
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10 },
  brand: { fontSize: 16, fontFamily: 'Helvetica-Bold' },
  titleBox: { flexGrow: 1, alignItems: 'center' },
  title: { fontSize: 15, fontFamily: 'Helvetica-Bold', backgroundColor: '#e4e7ee', paddingVertical: 4, paddingHorizontal: 16, borderRadius: 3 },
  sub: { fontSize: 7, color: MUTED, marginTop: 3 },
  kpi: { minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 8, borderRadius: 3, color: '#ffffff' },
  kpiNum: { fontSize: 16, fontFamily: 'Helvetica-Bold' },
  kpiLabel: { fontSize: 5.5 },
  date: { fontSize: 12, fontFamily: 'Helvetica-Bold', backgroundColor: '#e4e7ee', paddingVertical: 4, paddingHorizontal: 10, borderRadius: 3 },
  band: { flexDirection: 'row', alignItems: 'stretch', marginHorizontal: -4 },
  cell: { paddingHorizontal: 4 },
  colHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingHorizontal: 6, borderRadius: 3, color: '#ffffff', marginBottom: 5 },
  colName: { fontSize: 11, fontFamily: 'Helvetica-Bold' },
  colSub: { fontSize: 6, marginTop: 1 },
  colCount: { marginLeft: 'auto', fontSize: 13, fontFamily: 'Helvetica-Bold', backgroundColor: '#ffffff', paddingVertical: 1, paddingHorizontal: 5, borderRadius: 2 },
  stage: { marginBottom: 5, borderWidth: 0.6, borderStyle: 'dashed', backgroundColor: '#ffffff' },
  stageBar: { flexDirection: 'row', paddingVertical: 2.5, paddingHorizontal: 4 },
  stageLabel: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', textTransform: 'uppercase' },
  stageCount: { marginLeft: 'auto', fontSize: 7.5, fontFamily: 'Helvetica-Bold' },
  th: { flexDirection: 'row', backgroundColor: '#f4f5f8', borderBottomWidth: 0.5, borderBottomColor: LINE },
  thCell: { fontFamily: 'Helvetica-Bold', fontSize: 5.5, color: MUTED, paddingVertical: 1.5, paddingHorizontal: 2 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.4, borderBottomColor: LINE, backgroundColor: '#ffffff', minHeight: 9 },
  td: { paddingVertical: 1.5, paddingHorizontal: 2 },
  bold: { fontFamily: 'Helvetica-Bold' },
  tag: { fontSize: 5, fontFamily: 'Helvetica-Bold' },
  foot: { position: 'absolute', bottom: 10, left: 18, right: 18, flexDirection: 'row', justifyContent: 'space-between', fontSize: 6, color: MUTED },
});

export function BoardReportPdf({ title, subtitle, printedAt, fields, stages, columns, paper }: BoardReportProps) {
  const cols = REPORT_FIELDS.filter(f => fields.includes(f.key));
  const count = (c: ReportColumn) => stages.reduce((n, st) => n + (c.sections[st.key]?.length ?? 0), 0);
  const total = columns.reduce((n, c) => n + count(c), 0);
  // A fixed width per column: a band that breaks across pages keeps its columns where they were.
  const cell = [s.cell, { width: `${100 / Math.max(1, columns.length)}%` }];
  const [size, orientation] = paper === 'A3-portrait' ? ['A3', 'portrait'] as const : paper === 'A4-landscape' ? ['A4', 'landscape'] as const : ['A3', 'landscape'] as const;
  return (
    <Document title={`${title} — ${printedAt}`} author="Trust Lines ERP">
      <Page size={size} orientation={orientation} style={s.page} wrap>
        <View style={s.top}>
          <Text style={s.brand}>Trust Lines</Text>
          <View style={s.titleBox}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.sub}>{subtitle}</Text>
          </View>
          <View style={[s.kpi, { backgroundColor: '#2f7d4f' }]}>
            <Text style={s.kpiNum}>{total}</Text>
            <Text style={s.kpiLabel}>PROJECTS</Text>
          </View>
          <View style={[s.kpi, { backgroundColor: '#1d9bd7' }]}>
            <Text style={s.kpiNum}>{columns.length}</Text>
            <Text style={s.kpiLabel}>COLUMNS</Text>
          </View>
          <Text style={s.date}>{printedAt}</Text>
        </View>
        {/* Column heads on every page, then one band per stage so a stage starts on the same line in every
            column (like the sheet). Stages with no project are left out. A band may break across pages:
            rows never split, and what doesn't fit goes on, with its table, on the next page. */}
        <View style={s.band} fixed>
          {columns.map((c, ci) => (
            <View key={ci} style={cell}>
              <View style={[s.colHead, { backgroundColor: c.color }]}>
                <View>
                  <Text style={s.colName}>{c.name}</Text>
                  {c.sub ? <Text style={s.colSub}>{c.sub}</Text> : null}
                </View>
                <Text style={[s.colCount, { color: c.color }]}>{count(c)}</Text>
              </View>
            </View>
          ))}
        </View>
        {stages.flatMap(st => {
          const max = Math.max(0, ...columns.map(c => c.sections[st.key]?.length ?? 0));
          if (!max) return [];
          return [
            <View key={st.key} style={s.band}>
              {columns.map((c, ci) => {
                const rows = c.sections[st.key] ?? [];
                if (!rows.length) return <View key={ci} style={cell} />;
                return (
                  <View key={ci} style={cell}>
                  <View style={[s.stage, { borderColor: st.fg }]}>
                    <View style={[s.stageBar, { backgroundColor: st.bg, color: st.fg }]} minPresenceAhead={40}>
                      <Text style={s.stageLabel}>{st.label}</Text>
                      <Text style={s.stageCount}>{rows.length}</Text>
                    </View>
                    <View style={s.th}>
                      {cols.map(f => <Text key={f.key} style={[s.thCell, { flex: f.weight }]}>{f.label}</Text>)}
                    </View>
                    {rows.map((r, ri) => (
                      <View key={ri} style={s.tr} wrap={false}>
                        {cols.map(f => (
                          <View key={f.key} style={[s.td, { flex: f.weight }]}>
                            <Text style={f.key === 'no' ? [s.bold, { color: r.late ? '#b42318' : st.fg }] : f.key === 'title' ? s.bold : undefined}>{r[f.key] || ''}</Text>
                            {f.key === 'title' && (r.hold || r.late) && (
                              <Text style={[s.tag, { color: r.late ? '#b42318' : '#8a5a00' }]}>{[r.late && 'LATE', r.hold && 'ON HOLD'].filter(Boolean).join(' · ')}</Text>
                            )}
                          </View>
                        ))}
                      </View>
                    ))}
                  </View>
                  </View>
                );
              })}
            </View>
          ];
        })}
        <View style={s.foot} fixed>
          <Text>Trust Lines ERP · Dashboard · {subtitle}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
