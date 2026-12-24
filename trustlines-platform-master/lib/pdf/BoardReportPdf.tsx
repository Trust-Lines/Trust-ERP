import React from 'react';
import { Document, Page, View, Text, StyleSheet } from '@react-pdf/renderer';

// Dashboard → Print: the board as a printable report (A3 landscape by default). Built in the
// browser from the cards the board shows now (its filters applied); the person picks the fields.

export const REPORT_FIELDS = [
  { key: 'no', label: '#', weight: 0.6 },
  { key: 'title', label: 'Client', weight: 1.6 },
  { key: 'address', label: 'Address', weight: 2 },
  { key: 'types', label: 'Types', weight: 1.4 },
  { key: 'branch', label: 'Branch', weight: 0.6 },
  { key: 'stage', label: 'Stage', weight: 1.2 },
  { key: 'since', label: 'Step since', weight: 0.9 },
  { key: 'install', label: 'Install date', weight: 0.9 },
  { key: 'toTrust', label: 'To Trust', weight: 0.9 },
  { key: 'trustPm', label: 'Trust PM', weight: 1.1 },
  { key: 'tlinesPm', label: 'T-Lines PM', weight: 1.1 },
  { key: 'statuses', label: 'Status by type', weight: 2.4 },
  { key: 'deadline', label: 'Deadline', weight: 1.2 },
  { key: 'note', label: 'Note', weight: 1.8 },
] as const;

export type ReportFieldKey = typeof REPORT_FIELDS[number]['key'];
export type ReportRow = Record<ReportFieldKey, string> & { hold: boolean; late: boolean };
export interface ReportGroup { title: string; sub?: string; parts: { title: string; rows: ReportRow[] }[] }
export type ReportPaper = 'A3-landscape' | 'A3-portrait' | 'A4-landscape';

export interface BoardReportProps {
  title: string;
  subtitle: string;
  printedAt: string;
  fields: ReportFieldKey[];
  groups: ReportGroup[];
  paper: ReportPaper;
}

const INK = '#1f2a3d';
const MUTED = '#5f6b7d';
const LINE = '#d2d7e0';

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingBottom: 36, paddingHorizontal: 28, fontFamily: 'Helvetica', fontSize: 8, color: INK },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', borderBottomWidth: 2, borderBottomColor: INK, paddingBottom: 6, marginBottom: 10 },
  h1: { fontSize: 18, fontFamily: 'Helvetica-Bold' },
  sub: { fontSize: 9, color: MUTED, marginTop: 2 },
  group: { marginBottom: 12 },
  groupHead: { flexDirection: 'row', alignItems: 'center', backgroundColor: INK, color: '#ffffff', paddingVertical: 4, paddingHorizontal: 6 },
  groupTitle: { fontSize: 11, fontFamily: 'Helvetica-Bold' },
  groupSub: { fontSize: 8, marginLeft: 8, color: '#d2d7e0' },
  partHead: { flexDirection: 'row', backgroundColor: '#eef1f6', paddingVertical: 3, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: LINE },
  partTitle: { fontSize: 9, fontFamily: 'Helvetica-Bold' },
  partCount: { fontSize: 9, color: MUTED, marginLeft: 6 },
  th: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: INK, paddingVertical: 3 },
  thCell: { fontFamily: 'Helvetica-Bold', fontSize: 7.5, color: MUTED, paddingHorizontal: 4 },
  tr: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: LINE, paddingVertical: 3 },
  td: { paddingHorizontal: 4 },
  bold: { fontFamily: 'Helvetica-Bold' },
  tag: { fontSize: 6.5, fontFamily: 'Helvetica-Bold' },
  empty: { color: MUTED, paddingVertical: 4, paddingHorizontal: 6 },
  foot: { position: 'absolute', bottom: 16, left: 28, right: 28, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: MUTED },
});

export function BoardReportPdf({ title, subtitle, printedAt, fields, groups, paper }: BoardReportProps) {
  const cols = REPORT_FIELDS.filter(f => fields.includes(f.key));
  const total = groups.reduce((n, g) => n + g.parts.reduce((m, p) => m + p.rows.length, 0), 0);
  const [size, orientation] = paper === 'A3-portrait' ? ['A3', 'portrait'] as const : paper === 'A4-landscape' ? ['A4', 'landscape'] as const : ['A3', 'landscape'] as const;
  const header = (
    <View style={s.th} fixed>
      {cols.map(c => <Text key={c.key} style={[s.thCell, { flex: c.weight }]}>{c.label}</Text>)}
    </View>
  );
  return (
    <Document title={`${title} — ${printedAt}`} author="Trust Lines ERP">
      <Page size={size} orientation={orientation} style={s.page} wrap>
        <View style={s.head} fixed>
          <View>
            <Text style={s.h1}>{title}</Text>
            <Text style={s.sub}>{subtitle}</Text>
          </View>
          <Text style={s.sub}>{total} project{total === 1 ? '' : 's'} · printed {printedAt}</Text>
        </View>
        {header}
        {groups.map((g, gi) => (
          <View key={gi} style={s.group}>
            <View style={s.groupHead} wrap={false}>
              <Text style={s.groupTitle}>{g.title}</Text>
              {g.sub && <Text style={s.groupSub}>{g.sub}</Text>}
            </View>
            {g.parts.map((p, pi) => (
              <View key={pi}>
                <View style={s.partHead} wrap={false} minPresenceAhead={24}>
                  <Text style={s.partTitle}>{p.title}</Text>
                  <Text style={s.partCount}>{p.rows.length}</Text>
                </View>
                {p.rows.length === 0 && <Text style={s.empty}>No projects</Text>}
                {p.rows.map((r, ri) => (
                  <View key={ri} style={s.tr} wrap={false}>
                    {cols.map(c => (
                      <View key={c.key} style={[s.td, { flex: c.weight }]}>
                        <Text style={c.key === 'no' || c.key === 'title' ? s.bold : undefined}>{r[c.key] || '—'}</Text>
                        {c.key === 'title' && (r.hold || r.late) && (
                          <Text style={[s.tag, { color: r.late ? '#b42318' : '#8a5a00' }]}>{[r.late && 'LATE', r.hold && 'ON HOLD'].filter(Boolean).join(' · ')}</Text>
                        )}
                      </View>
                    ))}
                  </View>
                ))}
              </View>
            ))}
          </View>
        ))}
        <View style={s.foot} fixed>
          <Text>Trust Lines ERP · Dashboard</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
