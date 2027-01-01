import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import {
  Bold, BookHeart, CalendarDays, CalendarHeart, ChevronLeft, ChevronRight, Code2, Eraser, Feather, Heading2, Heading3,
  ListChecks,
  ImagePlus, Italic, List, ListOrdered, Minus, Quote, Redo2, Save, Trash2, Undo2, X
} from 'lucide-react';
import type { DiaryEntry, DiaryImage, VirtueElement, VirtuePath } from '../../shared/types';
import type { VirtueValue } from '../../shared/virtue';
import { parseIsoParts } from '../../shared/date';
import { occasionsOnDate, todosOnDate } from '../../shared/recurrence';
import { errorMessage, useUi } from '../ui';
import { DIARY_EXTRA, DIARY_SEAL, VOICE, seasonalContextFor } from '../themeCulture';
import { VirtueTagPicker } from './VirtueTagPicker';
import { createVirtueTagNode } from './virtueTagNode';

type DiaryCopy = (typeof DIARY_EXTRA)[keyof typeof DIARY_EXTRA];

function shiftIso(iso: string, delta: number): string {
  const parts = parseIsoParts(iso);
  if (!parts) return iso;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + delta));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function localDateLabel(iso: string): string {
  const parts = parseIsoParts(iso);
  if (!parts) return iso;
  return `${parts.year} 年 ${parts.month} 月 ${parts.day} 日`;
}

function weekday(iso: string): string {
  const parts = parseIsoParts(iso);
  if (!parts) return '';
  return ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][new Date(parts.year, parts.month - 1, parts.day).getDay()];
}

function plainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

async function compressImage(file: File, copy: DiaryCopy): Promise<{ data: string; thumb: string; width: number; height: number; byteSize: number }> {
  if (!file.type.startsWith('image/')) throw new Error(copy.errImageType);
  if (file.size > 30 * 1024 * 1024) throw new Error(copy.errImageSize);
  const bitmap = await createImageBitmap(file);
  const draw = (maxEdge: number, quality: number) => {
    const ratio = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * ratio));
    const height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(copy.errImageContext);
    context.drawImage(bitmap, 0, 0, width, height);
    return { url: canvas.toDataURL('image/webp', quality), width, height };
  };
  const full = draw(1680, 0.8);
  const thumb = draw(420, 0.72);
  bitmap.close();
  const data = full.url.split(',')[1] ?? '';
  const thumbData = thumb.url.split(',')[1] ?? '';
  const byteSize = Math.floor(data.length * 3 / 4);
  if (byteSize > 5 * 1024 * 1024) throw new Error(copy.errImageCompressed);
  return { data, thumb: thumbData, width: full.width, height: full.height, byteSize };
}

function DiaryImageCard({ image, copy, onCaption, onRemove }: { image: DiaryImage; copy: DiaryCopy; onCaption(id: string, caption: string): void; onRemove(image: DiaryImage): void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState(image.caption);
  useEffect(() => { let alive = true; window.suishi.diary.image(image.id, 'full').then((result) => { if (alive) setUrl(result); }); return () => { alive = false; }; }, [image.id]);
  useEffect(() => setCaption(image.caption), [image.caption]);
  return (
    <figure className="diary-photo">
      <div className="diary-photo-frame">{url ? <img src={url} alt={image.caption || copy.photoAlt} /> : <span className="diary-photo-loading">{copy.photoLoading}</span>}</div>
      <figcaption>
        <input value={caption} maxLength={120} placeholder={copy.captionPlaceholder} onChange={(event) => setCaption(event.target.value)} onBlur={() => { if (caption.trim() !== image.caption) onCaption(image.id, caption.trim()); }} aria-label={copy.captionAria} />
        <button className="mini-icon danger" onClick={() => onRemove(image)} title={copy.removePhotoTitle} aria-label={copy.removePhotoAria}><Trash2 size={13} /></button>
      </figcaption>
    </figure>
  );
}

interface DiaryBoardProps {
  initialDate: string;
  onClose(): void;
  onOpenOccasions(date: string): void;
  onOpenTodos(date: string): void;
  onOpenCalendar(date: string): void;
}

export default function DiaryBoard({ initialDate, onClose, onOpenOccasions, onOpenTodos, onOpenCalendar }: DiaryBoardProps) {
  const ui = useUi();
  const { snapshot, busy } = ui;
  const theme = ui.bootstrap.settings.theme;
  const voice = VOICE[theme];
  const copy = DIARY_EXTRA[theme];
  const [date, setDate] = useState(initialDate);
  const [entry, setEntry] = useState<DiaryEntry | null>(null);
  const [title, setTitle] = useState('');
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [virtuePicker, setVirtuePicker] = useState<{ initial?: VirtueValue; editing: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const loadToken = useRef(0);
  const pendingHtmlRef = useRef('');
  const applyingEntryRef = useRef(false);
  const sortedDiaries = useMemo(() => [...snapshot.diary].sort((a, b) => b.date.localeCompare(a.date)), [snapshot.diary]);
  const [textLength, setTextLength] = useState(0);
  const seal = DIARY_SEAL[theme];
  const seasonal = useMemo(() => seasonalContextFor(date, theme), [date, theme]);
  const dayOccasionCount = useMemo(() => occasionsOnDate(snapshot.occasions, date).length, [snapshot.occasions, date]);
  const dayTodoCount = useMemo(() => todosOnDate(snapshot.todos, date).length, [snapshot.todos, date]);

  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: false,
        underline: false,
        strike: false,
        trailingNode: false
      }),
      Placeholder.configure({
        placeholder: () => voice.diary.writeSomething
      }),
      createVirtueTagNode(theme)
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'diary-editor',
        'aria-label': copy.editorAria,
        spellcheck: 'false'
      }
    },
    onUpdate: ({ editor: current }) => {
      if (applyingEntryRef.current) return;
      setDirty(true);
      setTextLength(current.getText().replace(/\s+/g, ' ').trim().length);
    }
  });

  const applyEntry = (next: DiaryEntry | null) => {
    setEntry(next);
    setTitle(next?.title ?? '');
    const html = next?.html ?? '';
    if (editor) {
      applyingEntryRef.current = true;
      editor.commands.setContent(html || '<p></p>', { emitUpdate: false });
      setTextLength(plainText(html).length);
      pendingHtmlRef.current = '';
      setDirty(false);
      queueMicrotask(() => { applyingEntryRef.current = false; });
    } else {
      pendingHtmlRef.current = html;
      setDirty(false);
    }
  };

  // Tiptap 的实例在外层首次渲染后才就绪；若正文先到，就在它出现时补进纸面。
  useEffect(() => {
    if (!editor || !pendingHtmlRef.current) return;
    const html = pendingHtmlRef.current;
    pendingHtmlRef.current = '';
    applyingEntryRef.current = true;
    editor.commands.setContent(html, { emitUpdate: false });
    setTextLength(plainText(html).length);
    setDirty(false);
    queueMicrotask(() => { applyingEntryRef.current = false; });
  }, [editor]);

  useEffect(() => {
    editor?.setEditable(!loading);
  }, [editor, loading]);

  const load = async (target: string) => {
    const token = ++loadToken.current;
    setLoading(true);
    try {
      const result = await window.suishi.diary.get(target);
      if (token !== loadToken.current) return;
      setDate(target);
      applyEntry(result);
    } catch (error) { ui.notify(errorMessage(error), 'error'); }
    finally { if (token === loadToken.current) setLoading(false); }
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    window.suishi.diary.get(initialDate).then((result) => {
      if (!alive) return;
      applyEntry(result);
      setLoading(false);
    }).catch((error) => {
      if (alive) { setLoading(false); ui.notify(errorMessage(error), 'error'); }
    });
    return () => { alive = false; };
  }, [initialDate]);

  const requestSwitch = async (target: string) => {
    if (target === date) return;
    if (dirty) {
      const ok = await ui.confirm({ title: copy.switchTitle, body: copy.switchBody, confirmLabel: copy.switchConfirm, cancelLabel: copy.switchCancel });
      if (!ok) return;
      const saved = await saveNow(false);
      if (!saved) return;
    }
    await load(target);
  };

  const requestClose = async (after?: () => void) => {
    if (dirty) {
      const saved = await saveNow(false);
      if (!saved) {
        const discard = await ui.confirm({ title: copy.closeTitle, body: copy.closeBody, confirmLabel: copy.closeDiscard, cancelLabel: copy.closeStay, danger: true });
        if (!discard) return;
      }
    }
    onClose();
    after?.();
  };

  const saveNow = async (announce = true): Promise<boolean> => {
    if (saving) return false;
    setSaving(true);
    try {
      const html = editor && !editor.isEmpty ? editor.getHTML() : '';
      const plain = editor ? editor.getText().replace(/\s+/g, ' ').trim() : '';
      if (!plain && !title.trim() && entry?.images.length) {
        if (editor) editor.commands.setContent(entry.html || '<p></p>', { emitUpdate: false });
        setTextLength(plainText(entry.html).length);
        setDirty(false);
        if (announce) ui.notify(copy.toastPhotoOnly, 'success');
        return true;
      }
      if (!plain && !title.trim() && !(entry?.images.length)) {
        const ok = await ui.confirm({ title: copy.blankTitle, body: copy.blankBody, confirmLabel: copy.blankConfirm, danger: true });
        if (ok) { await window.suishi.diary.remove(date); applyEntry(null); if (announce) ui.notify(copy.toastBlankRemoved, 'success'); }
        return false;
      }
      const saved = await window.suishi.diary.save({ date, title: title.trim(), html });
      const images = (await window.suishi.diary.get(date))?.images ?? [];
      const merged: DiaryEntry | null = saved ? { ...saved, images } : entry ? { ...entry, images, title: title.trim() } : null;
      if (merged) {
        setEntry(merged);
        setTitle(merged.title);
        setDirty(false);
      }
      if (announce) ui.notify(saved ? copy.toastSavedNew : copy.toastSavedAgain, 'success');
      return true;
    } catch (error) { ui.notify(errorMessage(error), 'error'); return false; }
    finally { setSaving(false); }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveNow();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saving, title, entry, date, editor]);

  const refreshEntry = async () => {
    try { const next = await window.suishi.diary.get(date); applyEntry(next); }
    catch (error) { ui.notify(errorMessage(error), 'error'); }
  };

  const uploadImages = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (!list.length || uploading) return;
    setUploading(true);
    try {
      // 插图和题注刷新都会读回服务器上的正文；先把还没落笔的文字存好，避免被旧版本覆盖。
      if (dirty || title.trim()) {
        const saved = await saveNow(false);
        if (!saved) return;
      }
      for (const file of list) {
        const picked = await compressImage(file, copy);
        await window.suishi.diary.addImage({ date, caption: '', ...picked });
      }
      await refreshEntry();
      ui.notify(list.length === 1 ? copy.photoAddedOne : copy.photoAddedMany.replace('{n}', String(list.length)), 'success');
    } catch (error) { ui.notify(errorMessage(error), 'error'); }
    finally { setUploading(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const removeImage = async (image: DiaryImage) => {
    const ok = await ui.confirm({ title: copy.photoRemoveTitle, body: copy.photoRemoveBody, confirmLabel: copy.photoRemoveConfirm, danger: true });
    if (!ok) return;
    try { const next = await window.suishi.diary.removeImage(image.id); setEntry(next); ui.notify(copy.toastPhotoRemoved, 'success'); }
    catch (error) { ui.notify(errorMessage(error), 'error'); }
  };

  const updateCaption = async (id: string, caption: string) => {
    try {
      if (dirty) {
        const saved = await saveNow(false);
        if (!saved) return;
      }
      await window.suishi.diary.updateImageCaption(id, caption);
      await refreshEntry();
      ui.notify(copy.toastCaptionSaved, 'success');
    }
    catch (error) { ui.notify(errorMessage(error), 'error'); }
  };

  const removeDiary = async () => {
    const ok = await ui.confirm({ title: copy.diaryRemoveTitle, body: copy.diaryRemoveBody.replace('{n}', String(entry?.images.length ?? 0)), confirmLabel: copy.diaryRemoveConfirm, danger: true });
    if (!ok) return;
    try { await window.suishi.diary.remove(date); applyEntry(null); ui.notify(copy.toastDiaryRemoved, 'success'); }
    catch (error) { ui.notify(errorMessage(error), 'error'); }
  };

  const holdSelection = (event: ReactMouseEvent) => event.preventDefault();
  const chain = () => editor?.chain().focus();
  const selectedVirtue = (() => {
    const selection = editor?.state.selection as unknown as { node?: { type?: { name?: string }; attrs?: Record<string, unknown> } } | undefined;
    if (!selection?.node || selection.node.type?.name !== 'virtueTag') return null;
    const attrs = selection.node.attrs ?? {};
    const initial: VirtueValue = {
      path: (attrs.path === 'thought' ? 'thought' : 'deed') as VirtuePath,
      element: (attrs.element === 'wood' || attrs.element === 'fire' || attrs.element === 'earth' || attrs.element === 'metal' || attrs.element === 'water' || attrs.element === 'air' ? attrs.element : 'fire') as VirtueElement,
      scene: typeof attrs.scene === 'string' ? attrs.scene : ''
    };
    return { initial, editing: true };
  })();
  const heading2Active = editor?.isActive('heading', { level: 2 }) ?? false;
  const heading3Active = editor?.isActive('heading', { level: 3 }) ?? false;

  return (
    <div className={`diary-board ${focusMode ? 'is-focus' : ''}`} role="dialog" aria-modal="true" aria-label={voice.diary.title}>
      <div className="diary-sheet">
        <aside className="diary-index">
          <div className="diary-index-head"><span className="diary-mark">{voice.diary.mark}</span><div><strong>{voice.diary.title}</strong><small>{voice.diary.subtitle}</small></div></div>
          <button className="btn btn-primary diary-new" onClick={() => void requestSwitch(ui.today)}><BookHeart size={15} /> {voice.diary.todayButton}</button>
          <div className="diary-index-title">{voice.diary.writtenDays} <span>{sortedDiaries.length}</span></div>
          <div className="diary-list">
            {sortedDiaries.length === 0 ? <div className="diary-list-empty"><span>{voice.diary.emptyList}</span><small>{voice.diary.emptyListHint}</small></div> : sortedDiaries.map((item) => (
              <button key={item.date} className={`diary-list-item ${item.date === date ? 'is-active' : ''}`} onClick={() => void requestSwitch(item.date)}>
                <span className="diary-list-day">{parseIsoParts(item.date)?.day ?? item.date.slice(-2)}<small>{parseIsoParts(item.date)?.month ?? ''} 月</small></span>
                <span className="diary-list-copy"><strong>{item.title || `${voice.diary.untitled} · ${localDateLabel(item.date).slice(5)}`}</strong><small>{item.excerpt || voice.diary.photoOnly}</small></span>
                {item.imageCount > 0 && <span className="diary-list-photos">{item.imageCount} {voice.diary.photoUnit}</span>}
              </button>
            ))}
          </div>
          <p className="diary-index-note">{voice.diary.localNote}</p>
        </aside>

        <section className="diary-main">
          <header className="diary-toolbar">
            <div className="diary-date-nav">
              <button className="icon-btn" onClick={() => void requestSwitch(shiftIso(date, -1))} title={voice.diary.previous} aria-label={voice.diary.previous}><ChevronLeft size={18} /></button>
              <label className="diary-date-field"><CalendarDays size={15} /><input type="date" value={date} max={ui.today} onChange={(event) => { if (event.target.value) void requestSwitch(event.target.value); }} aria-label={copy.dateAria} /></label>
              <button className="icon-btn" onClick={() => void requestSwitch(shiftIso(date, 1))} disabled={date >= ui.today} title={voice.diary.next} aria-label={voice.diary.next}><ChevronRight size={18} /></button>
              <span className="diary-weekday">{localDateLabel(date)} · {weekday(date)}</span>
            </div>
            <div className="diary-window-actions">
              <button type="button" className="diary-quick-link diary-quick-occasions" onClick={() => onOpenOccasions(date)} title={voice.header.occasionsTitle}>
                <CalendarHeart size={14} />
                <span>{voice.header.occasions}</span>
                <i>{dayOccasionCount}</i>
              </button>
              <button type="button" className="diary-quick-link diary-quick-todos" onClick={() => onOpenTodos(date)} title={voice.header.todosTitle}>
                <ListChecks size={14} />
                <span>{voice.header.todos}</span>
                <i>{dayTodoCount}</i>
              </button>
              <button type="button" className="diary-quick-link diary-quick-calendar" onClick={() => void requestClose(() => onOpenCalendar(date))} title={copy.openCalendarTitle}>
                <CalendarDays size={14} />
                <span>{copy.openCalendar}</span>
              </button>
              <button className="text-btn" onClick={() => setFocusMode((value) => !value)}>{focusMode ? voice.diary.back : voice.diary.focus}</button>
              {entry && <button className="mini-icon danger" onClick={() => void removeDiary()} title={voice.diary.delete} aria-label={voice.diary.delete}><Trash2 size={15} /></button>}
              <button className="icon-btn diary-close" onClick={() => void requestClose()} title={voice.diary.close} aria-label={voice.diary.close}><X size={19} /></button>
            </div>
          </header>
          {loading ? <div className="diary-loading">{copy.loadingPage}</div> : (
            <>
              <div className={`diary-writing theme-${theme}`}>
                <div className="diary-paper-head">
                  <input className="diary-title" value={title} maxLength={80} placeholder={voice.diary.titlePlaceholder} onChange={(event) => { setTitle(event.target.value); setDirty(true); }} aria-label={voice.diary.titlePlaceholder} />
                  <span className="diary-date-watermark">{parseIsoParts(date)?.month}.{parseIsoParts(date)?.day}</span>
                </div>
                <div className="diary-motto-line">
                  <span>{voice.diary.ribbon}</span>
                  <span>{seal.subtitle}</span>
                </div>

                <div className="diary-toolbar-fixed">
                  <div className="diary-ribbon diary-ribbon-blocks" role="toolbar" aria-label={copy.toolbarBlocksAria}>
                    <span className="ribbon-group-label">{copy.groupBlocks}</span>
                    <button className={editor?.isActive('paragraph') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.setParagraph().run()} title={copy.paraTitle} aria-pressed={editor?.isActive('paragraph') ?? false}>{copy.para}</button>
                    <button className={heading2Active ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleHeading({ level: 2 }).run()} title={copy.heading2Title} aria-pressed={heading2Active}><Heading2 size={15} />{copy.heading2}</button>
                    <button className={heading3Active ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleHeading({ level: 3 }).run()} title={copy.heading3Title} aria-pressed={heading3Active}><Heading3 size={15} />{copy.heading3}</button>
                    <button className={editor?.isActive('blockquote') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleBlockquote().run()} title={copy.quoteTitle} aria-pressed={editor?.isActive('blockquote') ?? false}><Quote size={15} />{copy.quote}</button>
                  </div>
                  <div className="diary-ribbon diary-ribbon-forms" role="toolbar" aria-label={copy.toolbarFormsAria}>
                    <span className="ribbon-group-label">{copy.groupWords}</span>
                    <button className={editor?.isActive('bold') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleBold().run()} title={copy.boldTitle} aria-label={copy.bold} aria-pressed={editor?.isActive('bold') ?? false}><Bold size={15} /><span>{copy.bold}</span></button>
                    <button className={editor?.isActive('italic') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleItalic().run()} title={copy.italicTitle} aria-label={copy.italic} aria-pressed={editor?.isActive('italic') ?? false}><Italic size={15} /><span>{copy.italic}</span></button>
                    <button className={editor?.isActive('code') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleCode().run()} title={copy.codeTitle} aria-label={copy.code} aria-pressed={editor?.isActive('code') ?? false}><Code2 size={15} /><span>{copy.code}</span></button>
                    <i className="ribbon-separator" />
                    <button className={editor?.isActive('orderedList') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleOrderedList().run()} title={copy.orderedTitle} aria-label={copy.ordered} aria-pressed={editor?.isActive('orderedList') ?? false}><ListOrdered size={15} /><span>{copy.ordered}</span></button>
                    <button className={editor?.isActive('bulletList') ? 'is-active' : ''} onMouseDown={holdSelection} onClick={() => chain()?.toggleBulletList().run()} title={copy.bulletTitle} aria-label={copy.bullet} aria-pressed={editor?.isActive('bulletList') ?? false}><List size={15} /><span>{copy.bullet}</span></button>
                    <button onMouseDown={holdSelection} onClick={() => chain()?.setHorizontalRule().run()} title={copy.hrTitle} aria-label={copy.hr}><Minus size={15} /><span>{copy.hr}</span></button>
                    <button onMouseDown={holdSelection} onClick={() => chain()?.unsetAllMarks().clearNodes().run()} title={copy.clearTitle} aria-label={copy.clear}><Eraser size={15} /><span>{copy.clear}</span></button>
                    <i className="ribbon-separator" />
                    <button onMouseDown={holdSelection} onClick={() => chain()?.undo().run()} title={copy.undoTitle} aria-label={copy.undo}><Undo2 size={15} /><span>{copy.undo}</span></button>
                    <button onMouseDown={holdSelection} onClick={() => chain()?.redo().run()} title={copy.redoTitle} aria-label={copy.redo}><Redo2 size={15} /><span>{copy.redo}</span></button>
                    <span className="diary-ribbon-space" />
                    <button type="button" className="diary-virtue-btn" onMouseDown={holdSelection} onClick={() => setVirtuePicker({ editing: false })} title="在光标处插入德性小印；同一段可多枚，不同段可混用不同类别与元素。" aria-label="插入德性小印"><Feather size={15} /> 德性小印</button>
                    {selectedVirtue && <button type="button" className="diary-virtue-btn" onMouseDown={holdSelection} onClick={() => setVirtuePicker(selectedVirtue)} title="修改所选小印；也可按 Backspace 或 Delete 移除。" aria-label="修改所选德性小印"><Feather size={15} /> 改所选小印</button>}
                    <button className="diary-photo-btn" onClick={() => fileRef.current?.click()} disabled={uploading || saving || busy}><ImagePlus size={15} /> {uploading ? voice.diary.saving : voice.diary.insertPhoto}</button>
                    <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(event) => void uploadImages(event.target.files)} />
                    <button className="btn btn-primary btn-sm diary-save" onClick={() => void saveNow()} disabled={saving || uploading || busy}><Save size={14} /> {saving ? voice.diary.saving : voice.diary.save}</button>
                  </div>
                </div>

                {virtuePicker && (
                  <VirtueTagPicker
                    theme={theme}
                    domain="diary"
                    initial={virtuePicker.initial}
                    title={virtuePicker.editing ? '修改德性小印' : '插入德性小印'}
                    confirmLabel={virtuePicker.editing ? '保存小印' : '插入小印'}
                    onCancel={() => setVirtuePicker(null)}
                    onConfirm={(next) => {
                      if (!editor) return;
                      if (virtuePicker.editing) {
                        editor.chain().focus().updateAttributes('virtueTag', { path: next.path, element: next.element, scene: next.scene }).run();
                      } else {
                        editor.chain().focus().insertContent({ type: 'virtueTag', attrs: { path: next.path, element: next.element, scene: next.scene } }).run();
                      }
                      setVirtuePicker(null);
                    }}
                  />
                )}

                <div className="diary-editor-shell">
                  <EditorContent editor={editor} />
                </div>

                {entry && entry.images.length > 0 && (
                  <div className="diary-photos">
                    <div className="diary-photos-title"><span>{voice.diary.photoHeading}</span><i />{entry.images.length} {voice.diary.photoUnit}</div>
                    <div className="diary-photos-grid">{entry.images.map((image) => <DiaryImageCard key={image.id} image={image} copy={copy} onCaption={(id, caption) => void updateCaption(id, caption)} onRemove={(item) => void removeImage(item)} />)}</div>
                  </div>
                )}
              </div>
              <footer className="diary-status">
                <span>{dirty ? `● ${voice.diary.dirty}` : entry ? `${voice.diary.savedAt} · ${new Date(entry.updatedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : voice.diary.newPage}</span>
                <span>{textLength} {voice.diary.wordLabel}{entry?.images.length ? ` · ${entry.images.length} ${voice.diary.photoUnit}` : ''}</span>
                <span className="diary-status-tip">{voice.diary.saveHint}</span>
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
