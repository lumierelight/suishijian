import { useState } from 'react';
import { AlertTriangle, ArrowRight, CheckCircle2, FileJson, FileSpreadsheet, XCircle } from 'lucide-react';
import { IMPORT_COPY } from '../../shared/themeWorld';
import type { BackupPreview, BackupCounts, ImportPreview, RosterPreview } from '../../shared/types';
import { cx, errorMessage, Modal, useUi } from '../ui';

const BACKUP_KEYS: (keyof BackupCounts)[] = [
  'groups', 'people', 'occasions', 'relationships', 'todos', 'reminderDeliveries', 'diaries', 'diaryImages'
];

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function BackupSummary({ preview }: { preview: BackupPreview }) {
  const ui = useUi();
  const copy = IMPORT_COPY[ui.bootstrap.settings.theme];
  const keys = BACKUP_KEYS;
  return (
    <>
      <div className="import-file-line">
        <FileJson size={19} strokeWidth={1.5} />
        <div>
          <strong>{preview.fileName}</strong>
          <span>{copy.exportedAt.replace('{date}', formatDate(preview.exportedAt))}</span>
        </div>
      </div>
      <div className="import-counts">
        {keys.map((key) => (
          <div key={key} className="import-count">
            <span>{copy.labels[key]}</span>
            <strong>{preview.counts[key]}</strong>
            <small>{preview.newCounts[key] > 0 ? copy.newCount.replace('{n}', String(preview.newCounts[key])) : copy.already}</small>
          </div>
        ))}
      </div>
      <div className="notice notice-paper">
        <AlertTriangle size={16} strokeWidth={1.6} />
        <p>
          {copy.mergeBefore}<strong>{copy.mergeStrong}</strong>{copy.mergeAfter}
          {preview.duplicateTotal > 0 && copy.mergeDup.replace('{n}', String(preview.duplicateTotal))}
        </p>
      </div>
    </>
  );
}

function RosterSummary({ preview }: { preview: RosterPreview }) {
  const ui = useUi();
  const copy = IMPORT_COPY[ui.bootstrap.settings.theme];
  return (
    <>
      <div className="import-file-line">
        <FileSpreadsheet size={19} strokeWidth={1.5} />
        <div>
          <strong>{preview.fileName}</strong>
          <span>{copy.rosterLines.replace('{n}', String(preview.summary.total))}</span>
        </div>
      </div>
      <div className="roster-summary-line">
        <span className="roster-stat is-new"><CheckCircle2 size={14} /> {copy.newRows} <strong>{preview.summary.new}</strong></span>
        <span className="roster-stat is-dup"><ArrowRight size={14} /> {copy.duplicateRows} <strong>{preview.summary.duplicate}</strong></span>
        <span className="roster-stat is-bad"><XCircle size={14} /> {copy.invalidRows} <strong>{preview.summary.invalid}</strong></span>
      </div>
      <div className="roster-table-wrap">
        <table className="roster-table">
          <thead>
            <tr>{copy.cols.map((label) => <th key={label}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {preview.rows.map((row) => (
              <tr key={row.row} className={cx(`row-${row.action}`)}>
                <td>{row.row}</td>
                <td>{row.name || '—'}</td>
                <td>{row.group || '—'}</td>
                <td>{row.birthday || '—'}</td>
                <td>{row.calendar || '—'}</td>
                <td>
                  <span className="row-result">{row.action === 'new' ? copy.added : row.action === 'duplicate' ? copy.duplicate : copy.skipped}</span>
                  {row.message && <small title={row.message}>{row.message}</small>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="import-footnote">{copy.foot}</p>
    </>
  );
}

export default function ImportPreviewDialog({
  preview,
  onClose,
  onImported
}: {
  preview: ImportPreview;
  onClose(): void;
  onImported(kind: ImportPreview['kind']): void;
}) {
  const ui = useUi();
  const copy = IMPORT_COPY[ui.bootstrap.settings.theme];
  const [working, setWorking] = useState(false);
  const isBackup = preview.kind === 'backup';
  const nothingToImport = preview.kind === 'roster' && preview.summary.new === 0;

  const importNow = async () => {
    if (working || nothingToImport) return;
    setWorking(true);
    try {
      if (preview.kind === 'backup') {
        const { result } = await window.suishi.data.importBackup(preview.token);
        await ui.refresh();
        const total = Object.values(result).reduce((sum, count) => sum + count, 0);
        ui.notify(total > 0 ? copy.backupDone.replace('{n}', String(total)) : copy.backupEmpty, 'success');
      } else {
        const result = await window.suishi.data.importRoster(preview.token);
        await ui.refresh();
        ui.notify(
          copy.rosterDone
            .replace('{people}', String(result.addedPeople))
            .replace('{occasions}', String(result.addedOccasions))
            .replace('{groups}', String(result.addedGroups)),
          'success'
        );
      }
      onImported(preview.kind);
    } catch (error) {
      ui.notify(errorMessage(error), 'error');
    } finally {
      setWorking(false);
    }
  };

  return (
    <Modal
      title={isBackup ? copy.backupTitle : copy.rosterTitle}
      eyebrow={copy.eyebrow}
      size="lg"
      onClose={() => { if (!working) onClose(); }}
      footer={
        <div className="footer-actions footer-right">
          <button className="btn btn-ghost" onClick={onClose} disabled={working}>{copy.cancel}</button>
          <button className="btn btn-primary" onClick={() => void importNow()} disabled={working || nothingToImport}>
            {working ? copy.working : isBackup ? copy.confirmBackup : nothingToImport ? copy.none : copy.importRows.replace('{n}', String(preview.summary.new))}
          </button>
        </div>
      }
    >
      <div className="import-preview">
        {preview.kind === 'backup' ? <BackupSummary preview={preview} /> : <RosterSummary preview={preview} />}
      </div>
    </Modal>
  );
}
