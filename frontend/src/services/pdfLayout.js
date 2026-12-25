export const PDF_COLORS = { ink: [15, 23, 42], muted: [71, 85, 105], rule: [226, 232, 240], blue: [37, 99, 235], pale: [239, 246, 255] };

export function displayValue(value, fallback = 'Not available') {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return displayValue(value.name || value.label, fallback);
  const text = String(value).trim();
  if (!text || /^[a-f\d]{24}$/i.test(text)) return fallback;
  return text.replace(/[\u2013\u2014\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
}

export function displayDate(value) {
  if (!value) return 'Not available';
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime()) ? 'Not available' : date.toLocaleDateString('en-GB');
}

export function displayMoney(value) {
  if (value === null || value === undefined || value === '' || !Number.isFinite(Number(value))) return 'Not available';
  return `INR ${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function schoolHeader(doc, settings, title, subtitle) {
  const width = doc.internal.pageSize.getWidth();
  const margin = 14;
  doc.setFillColor(...PDF_COLORS.blue);
  doc.rect(0, 0, width, 3, 'F');
  doc.setTextColor(...PDF_COLORS.ink);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  const name = doc.splitTextToSize(displayValue(settings.schoolName, 'School'), width - 2 * margin);
  doc.text(name, margin, 14);
  let y = 14 + name.length * 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...PDF_COLORS.muted);
  const lines = [settings.address, settings.phone && `Phone: ${settings.phone}`, [settings.affiliationCode && `Affiliation: ${settings.affiliationCode}`, settings.schoolCode && `School code: ${settings.schoolCode}`].filter(Boolean).join(' | ')].filter(Boolean);
  lines.forEach(line => { const wrapped = doc.splitTextToSize(displayValue(line), width - 2 * margin); doc.text(wrapped, margin, y); y += wrapped.length * 4; });
  y += 3;
  doc.setDrawColor(...PDF_COLORS.rule); doc.line(margin, y, width - margin, y);
  y += 9; doc.setTextColor(...PDF_COLORS.ink); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(title, margin, y);
  if (subtitle) { y += 5; doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...PDF_COLORS.muted); doc.text(doc.splitTextToSize(subtitle, width - 2 * margin), margin, y); }
  return y + 6;
}

export function addPageFooters(doc, label) {
  const count = doc.getNumberOfPages();
  for (let page = 1; page <= count; page++) {
    doc.setPage(page);
    const width = doc.internal.pageSize.getWidth(); const height = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...PDF_COLORS.rule); doc.line(14, height - 12, width - 14, height - 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(...PDF_COLORS.muted);
    doc.text(label, 14, height - 7);
    doc.text(`Page ${page} of ${count}`, width - 14, height - 7, { align: 'right' });
  }
}
