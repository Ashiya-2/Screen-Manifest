// Trình ghi PDF tối giản: mỗi trang = 1 ảnh JPEG (nhúng nguyên bản, không nén lại)
// + một dòng chú thích thời gian/URL ở trên cùng. Không dùng thư viện ngoài.
const HEADER = 16;          // chiều cao dải chú thích (pt)
const PX_TO_PT = 0.75;      // 96 dpi -> 72 dpi

const pdfText = (s) => String(s).replace(/[^\x20-\x7E]/g, '?').replace(/([\\()])/g, '\\$1');
const n = (x) => Number(x.toFixed(2));

/** frames: [{ blob (JPEG), w, h, ts, url }] -> Blob PDF */
export function buildPdf(frames) {
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [];
  let pos = 0;
  const put = (p) => {
    if (typeof p === 'string') p = enc.encode(p);
    parts.push(p);
    pos += p.size ?? p.byteLength;
  };
  const obj = (num, body) => { offsets[num] = pos; put(`${num} 0 obj\n${body}\nendobj\n`); };

  put('%PDF-1.4\n');
  put(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

  const pageNums = [];
  frames.forEach((f, i) => {
    const img = 4 + i * 3, cont = img + 1, page = img + 2;
    const W = n(f.w * PX_TO_PT), H = n(f.h * PX_TO_PT);

    offsets[img] = pos;
    put(`${img} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${f.w} /Height ${f.h} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${f.blob.size} >>\nstream\n`);
    put(f.blob);
    put('\nendstream\nendobj\n');

    const maxChars = Math.max(10, Math.floor((W - 8) / 4.5));
    const label = pdfText(`#${i + 1}  ${new Date(f.ts).toLocaleString('sv-SE')}  ${f.url || ''}`.slice(0, maxChars));
    const stream = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q\nBT /F1 8 Tf 4 ${n(H + 5)} Td (${label}) Tj ET\n`;
    obj(cont, `<< /Length ${enc.encode(stream).byteLength} >>\nstream\n${stream}endstream`);

    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${n(H + HEADER)}] ` +
              `/Resources << /XObject << /Im0 ${img} 0 R >> /Font << /F1 3 0 R >> >> /Contents ${cont} 0 R >>`);
    pageNums.push(page);
  });

  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pageNums.length} /Kids [${pageNums.map((p) => `${p} 0 R`).join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  const size = 4 + frames.length * 3;
  const xrefPos = pos;
  let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let i = 1; i < size; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  put(xref);
  put(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return new Blob(parts, { type: 'application/pdf' });
}
