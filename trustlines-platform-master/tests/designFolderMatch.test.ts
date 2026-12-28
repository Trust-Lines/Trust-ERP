import { describe, expect, it } from 'vitest';
import { folderCandidates, isCandidateFolder, projectDigits } from '@/lib/design/folderMatch';
import { designFolderFromPath, serverPathOf } from '@/lib/design/serverFolders';

const MAIN = '/TRUSTLINES/TRUST LINES DS/Design/T LINES';
const OLD = '/TRUSTLINES/TRUST LINES DS/Design/Projects TO Orgnaize';

describe('folder matching', () => {
  it('reads the project number', () => {
    expect(projectDigits('STSE 330-EXT')).toBe('330');
    expect(projectDigits('STSE O-3')).toBeNull();
  });

  it('skips a project folder\'s inner folders', () => {
    expect(isCandidateFolder(`${MAIN}/1-Store Maker/x/309-N Broad St`)).toBe(true);
    expect(isCandidateFolder(`${MAIN}/1-Store Maker/x/309-N Broad St/1-Plan Layout`)).toBe(false);
  });

  it('offers same-number folders first, as whole numbers only', () => {
    const paths = [`${OLD}/W/1150-Marysville, WA`, `${OLD}/W/11500-Other`, `${OLD}/W/Broad Street Marysville Plaza`];
    const c = folderCandidates({ projectNo: 'STW 1150', name: 'Marysville Plaza', brand: null }, paths, p => p.startsWith(OLD));
    expect(c.map(x => x.path)).toEqual([paths[0], paths[2]]);
    expect(c[0]).toMatchObject({ reason: 'number', oldLayout: true });
    expect(c[1].reason).toBe('address');
  });

  it('shows Dropbox paths as server paths', () => {
    expect(serverPathOf(`${MAIN}/1-Store Maker/309-N Broad St`)).toBe('\\\\Trust-Supply\\Design\\TLines\\1-Store Maker\\309-N Broad St');
    expect(serverPathOf(`${OLD}/a`)).toBe('\\\\Trust-Supply\\Design\\Projects TO Orgnaize\\a');
  });

  it('keeps an old-layout folder as just its name', () => {
    const f = designFolderFromPath(`${OLD}/W/1150-Marysville, WA`, [MAIN]);
    expect(f).toMatchObject({ folder: '1150-Marysville, WA', state: null, serviceLine: null });
  });
});
