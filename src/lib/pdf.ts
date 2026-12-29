import { inflateSync } from 'node:zlib';

// More than any real 3 MB syllabus needs. Stops a small file that unpacks to something huge.
const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;

const countPageObjects = (text: string) => text.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;

/**
 * Page count from the raw PDF, including page objects inside compressed object streams.
 * Returns 0 if the pages can't be counted, e.g. because the file is encrypted or damaged.
 */
export function countPdfPages(bytes: Buffer): number {
  const text = bytes.toString('latin1');
  let pages = countPageObjects(text);
  let budget = MAX_UNPACKED_BYTES;

  for (const match of text.matchAll(/\/Type\s*\/ObjStm\b/g)) {
    const keyword = text.indexOf('stream', match.index + match[0].length);
    const end = text.indexOf('endstream', keyword);
    if (keyword < 0 || end < 0) return 0;
    const start = keyword + 'stream'.length + (text.startsWith('\r\n', keyword + 'stream'.length) ? 2 : 1);
    try {
      const unpacked = inflateSync(bytes.subarray(start, end), { maxOutputLength: budget });
      budget -= unpacked.length;
      if (budget <= 0) return 0;
      pages += countPageObjects(unpacked.toString('latin1'));
    } catch {
      return 0;
    }
  }
  return pages;
}
