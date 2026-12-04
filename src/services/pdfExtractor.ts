import * as pdfjsLib from 'pdfjs-dist';
import { apiPost } from '../lib/apiClient';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface ExtractedChunk {
  chunkIndex: number;
  pageStart: number;
  pageEnd: number;
  chapterTitle: string;
  content: string;
}

export interface DocumentExtractionResult {
  totalPages: number;
  usedOcr: boolean;
  chunks: ExtractedChunk[];
}

export async function extractDocumentText(
  file: File,
  onProgress?: (label: string, percent: number) => void
): Promise<DocumentExtractionResult> {
  const lower = file.name.toLowerCase();

  if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    onProgress?.('Reading text document...', 35);
    const text = await file.text();
    const pages = Math.max(1, Math.ceil(text.length / 2200));
    const chunks = chunkPlainText(text, pages);
    onProgress?.('Prepared document chunks.', 65);
    return { totalPages: pages, usedOcr: false, chunks };
  }

  if (!lower.endsWith('.pdf')) {
    throw new Error('Unsupported file format. Please upload a PDF, TXT, or Markdown study document.');
  }

  onProgress?.('Opening PDF document...', 10);
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const totalPages = pdf.numPages;
  const maxPagesToScan = Math.min(totalPages, 120);

  const pageTexts: Array<{ page: number; text: string }> = [];
  let totalChars = 0;

  for (let p = 1; p <= maxPagesToScan; p++) {
    const page = await pdf.getPage(p);
    const textContent = await page.getTextContent();
    const strings = textContent.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    const joined = strings.join(' ').replace(/\s+/g, ' ').trim();
    totalChars += joined.length;
    pageTexts.push({ page: p, text: joined });
    if (p % 5 === 0 || p === maxPagesToScan) {
      onProgress?.(
        `Extracting text from page ${p} of ${maxPagesToScan}...`,
        10 + Math.round((p / maxPagesToScan) * 35)
      );
    }
  }

  let usedOcr = false;
  const avgCharsPerPage = totalChars / Math.max(1, maxPagesToScan);

  // Scanned PDF OCR pathway via Gemini multimodal when embedded text is missing or sparse
  if (avgCharsPerPage < 45) {
    usedOcr = true;
    const ocrPageLimit = Math.min(maxPagesToScan, 12);
    for (let i = 0; i < ocrPageLimit; i++) {
      const pNum = i + 1;
      onProgress?.(`Running OCR on scanned page ${pNum} of ${ocrPageLimit}...`, 45 + Math.round((pNum / ocrPageLimit) * 25));
      const page = await pdf.getPage(pNum);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        const base64Image = dataUrl.split(',')[1] ?? '';
        if (base64Image) {
          const ocrRes = await apiPost<
            { base64Image: string; mimeType: 'image/jpeg'; pageNumber: number },
            { text: string }
          >('/api/ai/ocr-page', {
            base64Image,
            mimeType: 'image/jpeg',
            pageNumber: pNum,
          });
          if (ocrRes.text) {
            pageTexts[i] = { page: pNum, text: ocrRes.text };
          }
        }
      }
    }
  }

  const chunks: ExtractedChunk[] = [];
  let currentText = '';
  let chunkStartPage = 1;
  let chunkIndex = 0;

  for (const pt of pageTexts) {
    if (!pt.text) continue;
    const addition = `[Page ${pt.page}]\n${pt.text}\n\n`;
    if (currentText.length + addition.length > 9000 && currentText.length > 0) {
      chunks.push({
        chunkIndex,
        pageStart: chunkStartPage,
        pageEnd: Math.max(chunkStartPage, pt.page - 1),
        chapterTitle: '',
        content: currentText.trim(),
      });
      chunkIndex += 1;
      currentText = addition;
      chunkStartPage = pt.page;
    } else {
      if (!currentText) chunkStartPage = pt.page;
      currentText += addition;
    }
  }

  if (currentText.trim()) {
    chunks.push({
      chunkIndex,
      pageStart: chunkStartPage,
      pageEnd: maxPagesToScan,
      chapterTitle: '',
      content: currentText.trim(),
    });
  }

  if (chunks.length === 0) {
    chunks.push({
      chunkIndex: 0,
      pageStart: 1,
      pageEnd: totalPages,
      chapterTitle: '',
      content: `Document "${file.name}" (${totalPages} pages) contained minimal extractable text. Marked for manual student review.`,
    });
  }

  return { totalPages, usedOcr, chunks };
}

function chunkPlainText(text: string, totalPages: number): ExtractedChunk[] {
  const chunks: ExtractedChunk[] = [];
  const chunkSize = 8500;
  const totalChunks = Math.max(1, Math.ceil(text.length / chunkSize));
  for (let i = 0; i < totalChunks; i++) {
    const slice = text.slice(i * chunkSize, (i + 1) * chunkSize).trim();
    if (!slice) continue;
    const pageStart = Math.max(1, Math.floor((i / totalChunks) * totalPages) + 1);
    const pageEnd = Math.max(pageStart, Math.ceil(((i + 1) / totalChunks) * totalPages));
    chunks.push({
      chunkIndex: i,
      pageStart,
      pageEnd,
      chapterTitle: '',
      content: slice,
    });
  }
  return chunks;
}
