import fs from 'fs';
import path from 'path';
import mammoth from 'mammoth';
import pdfParse from 'pdf-parse';

/**
 * Document text extractor for .txt, .vtt, .srt, .md, .json, .docx, and .pdf (FR2)
 */
export async function parseDocumentText(filePath: string, originalName?: string): Promise<string> {
  if (!fs.existsSync(filePath)) {
    return '';
  }

  const ext = path.extname(originalName || filePath).toLowerCase();

  try {
    if (ext === '.docx') {
      const result = await mammoth.extractRawText({ path: filePath });
      return (result.value || '').replace(/\0/g, '').trim();
    }

    if (ext === '.pdf') {
      const dataBuffer = fs.readFileSync(filePath);
      const parsed = await pdfParse(dataBuffer);
      const text = (parsed.text || '').replace(/\0/g, '').trim();
      if (!text) {
        throw new Error('No selectable text found in PDF (it may be a scanned image).');
      }
      return text;
    }

    // Plain text / VTT / SRT / Markdown / JSON
    const buffer = fs.readFileSync(filePath);
    return buffer.toString('utf-8').replace(/\0/g, '');
  } catch (err: any) {
    console.warn(`[DocumentParser] Error parsing ${ext} document (${filePath}):`, err.message);
    if (ext === '.pdf' || ext === '.docx' || ext === '.doc') {
      throw new Error(`Failed to parse ${ext} file: ${err.message}`);
    }
    try {
      return fs.readFileSync(filePath, 'utf-8').replace(/\0/g, '');
    } catch {
      return '';
    }
  }
}
