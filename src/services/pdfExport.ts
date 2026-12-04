import { jsPDF } from 'jspdf';
import type { ExamPaper, Note } from '../types/study';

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

export function exportExamPaperToPdf(paper: ExamPaper, includeAnswerKey = false): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = 50;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 52) {
      doc.addPage();
      y = 50;
    }
  };

  // Formal Institution Banner
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(67, 56, 202);
  doc.text(
    (paper.institution || 'STUDYGENIUS ACADEMIC ASSESSMENT').toUpperCase(),
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(paper.title, maxWidth);
  doc.text(titleLines, pageWidth / 2, y, { align: 'center' });
  y += titleLines.length * 20 + 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  const subMeta = `${paper.subject}  ·  Time Allowed: ${paper.durationMinutes} mins  ·  Total Marks: ${paper.totalMarks}`;
  doc.text(subMeta, pageWidth / 2, y, { align: 'center' });
  y += 16;

  if (paper.bookTitle) {
    const srcLine = `Source: ${paper.bookTitle}${paper.chapterTitles.length ? ` (${paper.chapterTitles.slice(0, 4).join(', ')})` : ''}`;
    const srcLines = doc.splitTextToSize(srcLine, maxWidth);
    doc.setFontSize(9);
    doc.text(srcLines, pageWidth / 2, y, { align: 'center' });
    y += srcLines.length * 12 + 6;
  }

  doc.setDrawColor(203, 213, 225);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  // Candidate Details Strip
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Candidate Name: ______________________________', margin, y);
  doc.text('Roll / ID: ________________', pageWidth - margin, y, { align: 'right' });
  y += 18;

  // General Instructions
  if (paper.instructions) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('General Instructions:', margin, y);
    y += 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    const instLines = doc.splitTextToSize(paper.instructions, maxWidth);
    doc.text(instLines, margin, y);
    y += instLines.length * 13 + 10;
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 18;

  const optionLabels = ['A', 'B', 'C', 'D'];

  // Section A: MCQs
  if (paper.mcqs.length > 0) {
    const secAMarks = paper.mcqs.reduce((s, q) => s + q.marks, 0);
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('SECTION A — MULTIPLE CHOICE QUESTIONS', margin, y);
    doc.setFontSize(10);
    doc.text(`[${secAMarks} Marks]`, pageWidth - margin, y, { align: 'right' });
    y += 18;

    paper.mcqs.forEach((mcq, i) => {
      const qText = `${i + 1}. ${mcq.question}  [${mcq.marks}m]`;
      const qLines = doc.splitTextToSize(qText, maxWidth);
      ensureSpace(qLines.length * 14 + mcq.options.length * 14 + 12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(qLines, margin, y);
      y += qLines.length * 14 + 4;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(51, 65, 85);
      mcq.options.forEach((opt, optIdx) => {
        const optLine = `(${optionLabels[optIdx] ?? String(optIdx + 1)}) ${opt}`;
        const wrapped = doc.splitTextToSize(optLine, maxWidth - 18);
        ensureSpace(wrapped.length * 13 + 2);
        doc.text(wrapped, margin + 16, y);
        y += wrapped.length * 13 + 2;
      });
      y += 6;
    });
    y += 8;
  }

  // Section B: Short Questions
  if (paper.shortQuestions.length > 0) {
    const secBMarks = paper.shortQuestions.reduce((s, q) => s + q.marks, 0);
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('SECTION B — SHORT ANSWER QUESTIONS', margin, y);
    doc.setFontSize(10);
    doc.text(`[${secBMarks} Marks]`, pageWidth - margin, y, { align: 'right' });
    y += 18;

    paper.shortQuestions.forEach((sq, i) => {
      const qLines = doc.splitTextToSize(`Q${i + 1}. ${sq.question}`, maxWidth - 65);
      ensureSpace(qLines.length * 14 + 14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(qLines, margin, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(`[${sq.marks} Marks]`, pageWidth - margin, y, { align: 'right' });
      y += qLines.length * 14 + 10;
    });
    y += 8;
  }

  // Section C: Long Questions
  if (paper.longQuestions.length > 0) {
    const secCMarks = paper.longQuestions.reduce((s, q) => s + q.marks, 0);
    ensureSpace(36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('SECTION C — LONG / STRUCTURED QUESTIONS', margin, y);
    doc.setFontSize(10);
    doc.text(`[${secCMarks} Marks]`, pageWidth - margin, y, { align: 'right' });
    y += 18;

    paper.longQuestions.forEach((lq, i) => {
      const qLines = doc.splitTextToSize(`Q${i + 1}. ${lq.question}`, maxWidth - 65);
      ensureSpace(qLines.length * 14 + 18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(qLines, margin, y);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(`[${lq.marks} Marks]`, pageWidth - margin, y, { align: 'right' });
      y += qLines.length * 14 + 14;
    });
  }

  // Optional Answer Key & Marking Scheme
  if (includeAnswerKey) {
    doc.addPage();
    y = 50;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(67, 56, 202);
    doc.text('ANSWER KEY & MARKING SCHEME', margin, y);
    y += 18;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`${paper.title} · ${paper.subject}`, margin, y);
    y += 16;
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, pageWidth - margin, y);
    y += 18;

    if (paper.mcqs.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('Section A — MCQ Solutions', margin, y);
      y += 16;
      paper.mcqs.forEach((mcq, i) => {
        const line = `${i + 1}. Answer: ${mcq.correctAnswer}${mcq.explanation ? ` — ${mcq.explanation}` : ''}`;
        const wrapped = doc.splitTextToSize(line, maxWidth);
        ensureSpace(wrapped.length * 13 + 6);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 13 + 5;
      });
      y += 10;
    }

    if (paper.shortQuestions.length > 0) {
      ensureSpace(28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('Section B — Short Question Solutions', margin, y);
      y += 16;
      paper.shortQuestions.forEach((sq, i) => {
        const block = `Q${i + 1} [${sq.marks}m]: ${sq.modelAnswer}${sq.markingPoints ? `\nMarking Points: ${sq.markingPoints}` : ''}`;
        const wrapped = doc.splitTextToSize(block, maxWidth);
        ensureSpace(wrapped.length * 13 + 8);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 13 + 8;
      });
      y += 10;
    }

    if (paper.longQuestions.length > 0) {
      ensureSpace(28);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('Section C — Long Question Marking Rubric & Model Answer', margin, y);
      y += 16;
      paper.longQuestions.forEach((lq, i) => {
        const block = `Q${i + 1} [${lq.marks}m]: ${lq.modelAnswer}${lq.markingRubric ? `\nRubric: ${lq.markingRubric}` : ''}`;
        const wrapped = doc.splitTextToSize(block, maxWidth);
        ensureSpace(wrapped.length * 13 + 10);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        doc.text(wrapped, margin, y);
        y += wrapped.length * 13 + 10;
      });
    }
  }

  // Page footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${paper.title} · ${paper.subject}`, margin, pageHeight - 26);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 26, { align: 'right' });
  }

  const safeSlug = paper.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'exam-paper';
  doc.save(`${safeSlug}${includeAnswerKey ? '-with-key' : ''}.pdf`);
}

export function exportExamPaperToMarkdown(paper: ExamPaper, includeAnswerKey = true): void {
  const lines: string[] = [
    `# ${paper.title}`,
    `**Institution:** ${paper.institution || 'StudyGenius Academic Assessment'}`,
    `**Subject:** ${paper.subject} | **Duration:** ${paper.durationMinutes} mins | **Total Marks:** ${paper.totalMarks}`,
    paper.bookTitle ? `**Source Textbook:** ${paper.bookTitle}${paper.chapterTitles.length ? ` (${paper.chapterTitles.join(', ')})` : ''}` : '',
    '',
    `**Instructions:** ${paper.instructions}`,
    '',
  ];

  if (paper.mcqs.length > 0) {
    lines.push('## Section A — Multiple Choice Questions', '');
    paper.mcqs.forEach((m, i) => {
      lines.push(`${i + 1}. ${m.question} [${m.marks} Mark${m.marks > 1 ? 's' : ''}]`);
      m.options.forEach((opt, oi) => {
        lines.push(`   - ${['A', 'B', 'C', 'D'][oi] ?? oi + 1}) ${opt}`);
      });
      lines.push('');
    });
  }

  if (paper.shortQuestions.length > 0) {
    lines.push('## Section B — Short Answer Questions', '');
    paper.shortQuestions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question} [${q.marks} Marks]`);
    });
    lines.push('');
  }

  if (paper.longQuestions.length > 0) {
    lines.push('## Section C — Long / Structured Questions', '');
    paper.longQuestions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.question} [${q.marks} Marks]`);
    });
    lines.push('');
  }

  if (includeAnswerKey) {
    lines.push('---', '## Answer Key & Marking Scheme', '');
    if (paper.mcqs.length > 0) {
      lines.push('### Section A Answers');
      paper.mcqs.forEach((m, i) => {
        lines.push(`- Q${i + 1}: **${m.correctAnswer}** (${m.explanation})`);
      });
      lines.push('');
    }
    if (paper.shortQuestions.length > 0) {
      lines.push('### Section B Model Answers');
      paper.shortQuestions.forEach((q, i) => {
        lines.push(`- **Q${i + 1} [${q.marks}m]:** ${q.modelAnswer} *(Marking: ${q.markingPoints})*`);
      });
      lines.push('');
    }
    if (paper.longQuestions.length > 0) {
      lines.push('### Section C Model Answers & Rubric');
      paper.longQuestions.forEach((q, i) => {
        lines.push(`- **Q${i + 1} [${q.marks}m]:** ${q.modelAnswer}\n  *Rubric:* ${q.markingRubric}`);
      });
    }
  }

  const blob = new Blob([lines.filter((l) => l !== undefined).join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeSlug = paper.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50) || 'exam-paper';
  a.download = `${safeSlug}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportAdminReportToPdf(params: {
  title: string;
  generatedBy: string;
  summaryMetrics: Array<{ label: string; value: string }>;
  rows: Array<{ col1: string; col2: string; col3: string; col4: string }>;
  headers: [string, string, string, string];
}): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxWidth = pageWidth - margin * 2;
  let y = 50;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 50;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(67, 56, 202);
  doc.text('STUDYGENIUS AI  ·  INSTITUTIONAL REPORT', margin, y);
  y += 20;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 23, 42);
  doc.text(params.title, margin, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Generated by ${params.generatedBy} on ${new Date().toLocaleString()}`,
    margin,
    y
  );
  y += 14;

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 20;

  // Metrics Grid
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('Executive Summary', margin, y);
  y += 16;

  params.summaryMetrics.forEach((m) => {
    ensureSpace(18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`${m.label}:`, margin, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(m.value, margin + 210, y);
    y += 16;
  });

  y += 14;
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  const colWidths = [maxWidth * 0.36, maxWidth * 0.24, maxWidth * 0.2, maxWidth * 0.2];
  const colX = [
    margin,
    margin + colWidths[0],
    margin + colWidths[0] + colWidths[1],
    margin + colWidths[0] + colWidths[1] + colWidths[2],
  ];

  doc.text(params.headers[0], colX[0], y);
  doc.text(params.headers[1], colX[1], y);
  doc.text(params.headers[2], colX[2], y);
  doc.text(params.headers[3], colX[3], y);
  y += 8;
  doc.line(margin, y, pageWidth - margin, y);
  y += 14;

  params.rows.forEach((r) => {
    ensureSpace(22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text(r.col1.slice(0, 34), colX[0], y);
    doc.text(r.col2.slice(0, 22), colX[1], y);
    doc.text(r.col3.slice(0, 18), colX[2], y);
    doc.text(r.col4.slice(0, 18), colX[3], y);
    y += 16;
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text('StudyGenius AI · Institutional Report', margin, pageHeight - 24);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 24, { align: 'right' });
  }

  const slug = params.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 45) || 'report';
  doc.save(`${slug}.pdf`);
}
