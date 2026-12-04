import { jsPDF } from 'jspdf';
import type { Note } from '../types/study';

export function exportNoteToPdf(note: Note): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 52;
  const maxWidth = pageWidth - margin * 2;
  let y = 56;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 56) {
      doc.addPage();
      y = 56;
    }
  };

  // Header metadata
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(67, 56, 202);
  doc.text('STUDYGENIUS AI  ·  ACADEMIC STUDY DOCUMENT', margin, y);
  y += 22;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(note.title, maxWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 22 + 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const metaLine = `${note.subject}  ·  ${note.bookTitle || 'Study Material'}  ·  ${note.chapterTitle || 'General'}  ·  Generated ${new Date().toLocaleDateString()}`;
  const metaLines = doc.splitTextToSize(metaLine, maxWidth);
  doc.text(metaLines, margin, y);
  y += metaLines.length * 14 + 12;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;

  // Main body content
  const rawLines = note.contentMarkdown.split('\n');
  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      y += 8;
      continue;
    }

    if (trimmed.startsWith('#')) {
      const heading = trimmed.replace(/^#+\s*/, '');
      ensureSpace(28);
      y += 6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(15, 23, 42);
      const lines = doc.splitTextToSize(heading, maxWidth);
      doc.text(lines, margin, y);
      y += lines.length * 17 + 4;
    } else {
      const cleaned = trimmed.replace(/\*\*/g, '');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(30, 41, 59);
      const lines = doc.splitTextToSize(cleaned, maxWidth);
      ensureSpace(lines.length * 14 + 6);
      doc.text(lines, margin, y);
      y += lines.length * 14 + 4;
    }
  }

  if (note.definitions.length > 0) {
    ensureSpace(40);
    y += 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('Important Definitions', margin, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    for (const def of note.definitions) {
      const lines = doc.splitTextToSize(`• ${def}`, maxWidth);
      ensureSpace(lines.length * 14 + 4);
      doc.text(lines, margin, y);
      y += lines.length * 14 + 4;
    }
  }

  if (note.formulas.length > 0) {
    ensureSpace(40);
    y += 14;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text('Formula Sheet', margin, y);
    y += 18;
    doc.setFont('courier', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    for (const f of note.formulas) {
      const lines = doc.splitTextToSize(`• ${f}`, maxWidth);
      ensureSpace(lines.length * 14 + 4);
      doc.text(lines, margin, y);
      y += lines.length * 14 + 4;
    }
  }

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `StudyGenius AI · ${note.subject}`,
      margin,
      pageHeight - 28
    );
    doc.text(
      `Page ${i} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 28,
      { align: 'right' }
    );
  }

  const safeSlug = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'study-notes';
  doc.save(`${safeSlug}.pdf`);
}
