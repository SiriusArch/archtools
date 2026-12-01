// archtools · Kent Dokusu - A4 rapor (PDF). Sayfalar 210 × 297 birimlik SVG'lerdir (1 birim = 1 mm).
// Türkçe harfler için DejaVu Sans (Bitstream Vera lisansı, fonts/LICENSE-DejaVu.txt) yalnızca Latin + Türkçe
// karakterlere indirilmiş olarak gömülür. Yazılar seçilebilir ve aranabilir kalır.
import { jsPDF } from 'jspdf';
import 'svg2pdf.js';
import REG from '../fonts/DejaVuSans.ttf';
import BOLD from '../fonts/DejaVuSans-Bold.ttf';

export const FONT = 'DejaVuSans';
function fonts(doc) {
  doc.addFileToVFS('DejaVuSans.ttf', REG);
  doc.addFont('DejaVuSans.ttf', FONT, 'normal');
  doc.addFileToVFS('DejaVuSans-Bold.ttf', BOLD);
  doc.addFont('DejaVuSans-Bold.ttf', FONT, 'bold');
  doc.setFont(FONT, 'normal');
}
/** pages: SVG dizgeleri (A4 dikey). meta: { title, subject, author, keywords }. Dönen: Blob */
export async function pdf(pages, meta = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  fonts(doc);
  doc.setProperties({ title: meta.title || 'Rapor', subject: meta.subject || '', author: meta.author || 'archtools', keywords: meta.keywords || '', creator: 'archtools · Kent Dokusu' });
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-99999px;top:0;width:10px;height:10px;overflow:hidden';
  document.body.appendChild(holder);
  try {
    for (let i = 0; i < pages.length; i++) {
      if (i) doc.addPage('a4', 'portrait');
      holder.innerHTML = pages[i];
      const svg = holder.querySelector('svg');
      await doc.svg(svg, { x: 0, y: 0, width: 210, height: 297 });
    }
  } finally { holder.remove(); }
  return doc.output('blob');
}
