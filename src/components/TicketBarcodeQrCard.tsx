import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import {
  QrCode,
  ScanBarcode,
  Copy,
  Check,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  normalize16DigitCodeInput,
  parse16DigitTicketCode,
} from '../utils/ticketCode';

interface TicketBarcodeQrCardProps {
  code: string;
  title: string;
  subtitle?: string;
  badgeText?: string;
  accentColor?: string;
  concertName?: string;
  compact?: boolean;
  onRegenerateCode?: () => void;
  regenerateLabel?: string;
}

export const TicketBarcodeQrCard: React.FC<TicketBarcodeQrCardProps> = ({
  code,
  title,
  subtitle,
  badgeText,
  accentColor = '#0F172A',
  concertName,
  compact = false,
  onRegenerateCode,
  regenerateLabel = 'อัปเดตรหัสให้ตรงกับวันที่/เลขโต๊ะ',
}) => {
  const cleanCode = normalize16DigitCodeInput(code) || '0000000000000000';
  const decoded = useMemo(() => parse16DigitTicketCode(cleanCode), [cleanCode]);

  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [downloading, setDownloading] = useState<boolean>(false);

  // Render real scannable QR Code using qrcode library
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(cleanCode, {
      width: compact ? 160 : 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error('QR generation failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [cleanCode, compact]);

  // Render real scannable CODE128 Barcode using jsbarcode
  useEffect(() => {
    if (!barcodeSvgRef.current) return;
    try {
      JsBarcode(barcodeSvgRef.current, cleanCode, {
        format: 'CODE128',
        lineColor: '#0F172A',
        background: '#FFFFFF',
        width: compact ? 1.5 : 1.85,
        height: compact ? 42 : 54,
        displayValue: true,
        font: 'JetBrains Mono, ui-monospace, monospace',
        fontSize: compact ? 11 : 13,
        fontOptions: 'bold',
        textMargin: 3,
        margin: 4,
      });
    } catch (err) {
      console.error('Barcode generation failed:', err);
    }
  }, [cleanCode, compact]);

  const handleCopyCode = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback copy via temporary input
      const temp = document.createElement('input');
      temp.value = cleanCode;
      document.body.appendChild(temp);
      temp.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(temp);
      }
    }
  };

  const handleDownloadPassPng = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setDownloading(true);
    try {
      const width = 760;
      const height = 430;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // White pass background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      // Header accent bar
      ctx.fillStyle = accentColor;
      ctx.fillRect(0, 0, width, 92);

      // Header text
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(title, 28, 42);
      ctx.font = '15px sans-serif';
      const headerSub = [concertName, badgeText, subtitle].filter(Boolean).join(' · ');
      ctx.fillText(headerSub || `รหัสอ้างอิง ${cleanCode}`, 28, 70);

      // High-res QR on left
      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, cleanCode, {
        width: 210,
        margin: 1,
        errorCorrectionLevel: 'M',
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      ctx.drawImage(qrCanvas, 28, 120, 210, 210);

      // Border around QR
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 2;
      ctx.strokeRect(24, 116, 218, 218);

      // High-res Barcode on right
      const barcodeCanvas = document.createElement('canvas');
      JsBarcode(barcodeCanvas, cleanCode, {
        format: 'CODE128',
        lineColor: '#0F172A',
        background: '#FFFFFF',
        width: 2.2,
        height: 92,
        displayValue: true,
        font: 'monospace',
        fontSize: 18,
        fontOptions: 'bold',
        textMargin: 6,
        margin: 8,
      });

      const rightX = 272;
      const maxBarcodeWidth = width - rightX - 28;
      const drawW = Math.min(maxBarcodeWidth, barcodeCanvas.width);
      const drawH = Math.round((barcodeCanvas.height / barcodeCanvas.width) * drawW);
      ctx.drawImage(barcodeCanvas, rightX, 126, drawW, drawH);

      // Code breakdown panel on bottom-right
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(rightX, 272, maxBarcodeWidth, 62);
      ctx.strokeStyle = '#CBD5E1';
      ctx.strokeRect(rightX, 272, maxBarcodeWidth, 62);

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(`CODE: ${cleanCode}`, rightX + 14, 298);

      if (decoded) {
        ctx.fillStyle = '#475569';
        ctx.font = '14px sans-serif';
        ctx.fillText(
          `วันที่ (ววดดปป): ${decoded.datePartDDMMYY} (${decoded.formattedDateThai}) | โซน: ${decoded.zoneLabel} (${decoded.zoneCode}) | เลขที่: #${decoded.sequenceNumber}`,
          rightX + 14,
          322
        );
      }

      // Footer line
      ctx.fillStyle = '#64748B';
      ctx.font = '13px sans-serif';
      ctx.fillText(
        'แสดง QR Code หรือ Barcode นี้หน้างานเพื่อยืนยันการซื้อ เช็คชื่อ และเช็คอินเข้างาน',
        28,
        396
      );

      const link = document.createElement('a');
      link.download = `Ticket_${cleanCode}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (err) {
      console.error('Failed to download PNG ticket pass:', err);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className={`bg-white text-slate-900 rounded-2xl border border-slate-200 ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 space-y-3'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Top Bar: Label + 16-digit breakdown + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold text-white shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            <QrCode className="w-3 h-3" />
            QR &amp; Barcode 16 หลัก
          </span>
          <span className="font-mono tabular-nums text-xs sm:text-sm font-extrabold text-slate-900 tracking-wider select-all">
            {cleanCode}
          </span>
          {decoded && (
            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-slate-500">
              <span>[{decoded.datePartDDMMYY}]</span>
              <span>·</span>
              <span>
                [{decoded.zoneCode}: {decoded.zoneLabel}]
              </span>
              <span>·</span>
              <span>[{decoded.tableDigits8}]</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onRegenerateCode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRegenerateCode();
              }}
              title={regenerateLabel}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              ซิงก์รหัสล่าสุด
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyCode}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
              copied
                ? 'bg-emerald-600 text-white border-emerald-700'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
            }`}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
            {copied ? 'คัดลอกแล้ว' : 'คัดลอกรหัส'}
          </button>
          <button
            type="button"
            onClick={handleDownloadPassPng}
            disabled={downloading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-900 hover:bg-slate-800 text-white border border-slate-900 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            {downloading ? 'กำลังสร้าง...' : 'บันทึก PNG'}
          </button>
        </div>
      </div>

      {/* Scannable QR Code + CODE128 Barcode Row */}
      <div className="flex flex-col sm:flex-row items-center gap-3.5">
        {/* QR Code Box */}
        <div className="p-2 bg-white border border-slate-200 rounded-xl shrink-0 flex flex-col items-center">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`QR Code ${cleanCode}`}
              className={compact ? 'w-20 h-20 object-contain' : 'w-24 h-24 object-contain'}
            />
          ) : (
            <div
              className={`${
                compact ? 'w-20 h-20' : 'w-24 h-24'
              } flex items-center justify-center bg-slate-50 text-slate-400`}
            >
              <QrCode className="w-6 h-6" />
            </div>
          )}
          <span className="text-[10px] font-mono text-slate-500 mt-0.5">QR CHECK-IN</span>
        </div>

        {/* Barcode + Segmented Guide */}
        <div className="flex-1 min-w-0 w-full flex flex-col items-center sm:items-start justify-center gap-1.5">
          <div className="w-full overflow-x-auto bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 flex items-center justify-center sm:justify-start">
            <svg
              ref={barcodeSvgRef}
              aria-label={`Barcode ${cleanCode}`}
              className="max-w-full h-auto"
            />
          </div>

          {decoded && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1">
                <ScanBarcode className="w-3.5 h-3.5 text-slate-400" />
                ววดดปป: <strong className="text-slate-900">{decoded.datePartDDMMYY}</strong> (
                {decoded.formattedDateThai})
              </span>
              <span>
                ประเภท: <strong className="text-slate-900">{decoded.zoneCode}</strong> (
                {decoded.zoneLabel})
              </span>
              <span>
                ลำดับ: <strong className="text-slate-900">#{decoded.sequenceNumber}</strong>
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
