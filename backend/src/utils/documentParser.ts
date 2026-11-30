import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

/**
 * Robust document text extractor for .txt, .vtt, .srt, .docx, and .pdf (FR2)
 */
export async function parseDocumentText(filePath: string, originalName?: string): Promise<string> {
  if (!fs.existsSync(filePath)) {
    return '';
  }

  const ext = path.extname(originalName || filePath).toLowerCase();

  try {
    if (ext === '.docx') {
      return extractTextFromDocx(filePath);
    }

    if (ext === '.pdf') {
      return extractTextFromPdf(filePath);
    }

    // Default plain text / vtt / srt / md / json
    const buffer = fs.readFileSync(filePath);
    return buffer.toString('utf-8');
  } catch (err: any) {
    console.warn(`[DocumentParser] Error parsing ${ext} document (${filePath}):`, err.message);
    // Fallback to raw utf8 read
    try {
      return fs.readFileSync(filePath, 'utf-8');
    } catch {
      return '';
    }
  }
}

/**
 * Native DOCX text extraction
 * DOCX is a zip archive. We locate and decompress word/document.xml, then extract all <w:t> tags.
 */
function extractTextFromDocx(filePath: string): string {
  const buffer = fs.readFileSync(filePath);
  
  // Search for the word/document.xml file entry in the zip directory
  // In a zip file, each local file header starts with 0x04034b50
  let searchOffset = 0;
  while (searchOffset < buffer.length - 30) {
    const header = buffer.readUInt32LE(searchOffset);
    if (header === 0x04034b50) {
      const compression = buffer.readUInt16LE(searchOffset + 8);
      const compressedSize = buffer.readUInt32LE(searchOffset + 18);
      const fileNameLen = buffer.readUInt16LE(searchOffset + 26);
      const extraFieldLen = buffer.readUInt16LE(searchOffset + 28);
      const fileName = buffer.toString('utf8', searchOffset + 30, searchOffset + 30 + fileNameLen);

      const dataOffset = searchOffset + 30 + fileNameLen + extraFieldLen;

      if (fileName === 'word/document.xml') {
        const compressedData = buffer.subarray(dataOffset, dataOffset + compressedSize);
        let xml = '';
        if (compression === 8) {
          // Deflated
          xml = zlib.inflateRawSync(compressedData).toString('utf8');
        } else {
          // Stored uncompressed
          xml = compressedData.toString('utf8');
        }

        // Extract paragraphs (<w:p>) and text (<w:t>)
        const paragraphs = xml.split(/<\/w:p>/g);
        const resultLines: string[] = [];

        for (const p of paragraphs) {
          const textMatches = p.match(/<w:t[^>]*>(.*?)<\/w:t>/g);
          if (textMatches) {
            const line = textMatches
              .map((m) => m.replace(/<[^>]+>/g, ''))
              .join('');
            if (line.trim()) {
              resultLines.push(line.trim());
            }
          }
        }

        return resultLines.join('\n');
      }

      searchOffset = dataOffset + compressedSize;
    } else {
      searchOffset++;
    }
  }

  // Fallback: search for any XML tags inside buffer
  const asString = buffer.toString('utf-8');
  const textMatches = asString.match(/<w:t[^>]*>(.*?)<\/w:t>/g);
  if (textMatches) {
    return textMatches.map((m) => m.replace(/<[^>]+>/g, '')).join(' ');
  }

  return '';
}

/**
 * Native PDF text extraction
 * Scans PDF stream objects, inflates FlateDecode streams, and extracts BT...ET text blocks.
 */
function extractTextFromPdf(filePath: string): string {
  const buffer = fs.readFileSync(filePath);
  const pdfString = buffer.toString('latin1');
  const extractedChunks: string[] = [];

  // Locate stream...endstream blocks
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(pdfString)) !== null) {
    const rawStream = match[1];
    const streamBuffer = Buffer.from(rawStream, 'latin1');

    let textContent = '';
    // Try inflating with zlib
    try {
      const decompressed = zlib.inflateSync(streamBuffer);
      textContent = decompressed.toString('utf-8');
    } catch {
      try {
        const decompressed = zlib.inflateRawSync(streamBuffer);
        textContent = decompressed.toString('utf-8');
      } catch {
        textContent = rawStream;
      }
    }

    // Extract text in BT ... ET blocks: (text) Tj or [(t)(e)(x)(t)] TJ
    const btRegex = /BT[\s\S]*?ET/g;
    let btMatch: RegExpExecArray | null;
    while ((btMatch = btRegex.exec(textContent)) !== null) {
      const block = btMatch[0];
      // Match (string) Tj or [(s) 12 (t)] TJ
      const tjMatches = block.match(/\((.*?)\)\s*Tj/g);
      if (tjMatches) {
        for (const tj of tjMatches) {
          const text = tj.replace(/^.*\(/, '').replace(/\)\s*Tj$/, '');
          extractedChunks.push(text);
        }
      }

      const arrayMatches = block.match(/\[(.*?)\]\s*TJ/g);
      if (arrayMatches) {
        for (const arr of arrayMatches) {
          const innerStrings = arr.match(/\((.*?)\)/g);
          if (innerStrings) {
            const joined = innerStrings.map((s) => s.slice(1, -1)).join('');
            extractedChunks.push(joined);
          }
        }
      }
    }
  }

  if (extractedChunks.length > 0) {
    return extractedChunks.join(' ').replace(/\s+/g, ' ').trim();
  }

  // Fallback: look for simple literal strings in the PDF
  const simpleStrings = pdfString.match(/\(([A-Za-z0-9 .,!?:;\-'\n\r]{4,})\)/g);
  if (simpleStrings) {
    return simpleStrings.map((s) => s.slice(1, -1)).join(' ');
  }

  return '';
}
