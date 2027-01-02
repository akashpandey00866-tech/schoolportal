import { generateReceiptPDF } from './receiptPdfService';

self.onmessage = ({data})=>{
  try {
    const buffer=generateReceiptPDF(...data).output('arraybuffer');
    self.postMessage(buffer,[buffer]);
  } catch {
    self.postMessage(null);
  }
};
