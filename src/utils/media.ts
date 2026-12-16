import {
  getDriveConnectionState,
  uploadImageToDriveFolder,
} from '../services/googleDriveGis';

/**
 * Media & URL safety helpers:
 * - Compresses uploaded slip/receipt images client-side.
 * - Automatically uploads images to the dedicated Google Drive folder ("Concert_App_Images")
 *   when Google Drive is connected so JSON backups never bloat with Base64 strings.
 * - Gracefully falls back to compact local Data URLs when Drive is not connected.
 * - Validates URLs to prevent unsafe schemes (e.g., javascript:, vbscript:).
 */

export function sanitizeSafeUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';

  // Allow safe data:image/* URIs for offline/fallback slips/receipts
  if (/^data:image\/(png|jpeg|jpg|webp|gif|bmp|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }

  // Allow http:// and https:// URLs only
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Handle bare Google Drive links without protocol
    if (/^(drive\.google\.com|docs\.google\.com|lh3\.googleusercontent\.com)\//i.test(trimmed)) {
      return `https://${trimmed}`;
    }
  }

  return '';
}

export function isSafeDisplayUrl(rawUrl: string): boolean {
  return Boolean(sanitizeSafeUrl(rawUrl));
}

/**
 * Compresses an uploaded image File into a compact JPEG data URL.
 * Falls back to raw FileReader data URL if canvas compression fails.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        reject(new Error('ข้อมูลรูปภาพไม่ถูกต้อง'));
        return;
      }

      // If image is already small (< 180 KB), keep as-is
      if (file.size <= 180 * 1024) {
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            const scale = Math.min(maxDimension / width, maxDimension / height);
            width = Math.max(1, Math.round(width * scale));
            height = Math.max(1, Math.round(height * scale));
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string): { blob: Blob; mimeType: string; ext: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error('ข้อมูลรูปภาพไม่ถูกต้อง');
  }
  const mimeType = match[1].toLowerCase();
  let binaryStr: string;
  try {
    binaryStr = atob(match[2].replace(/\s+/g, ''));
  } catch (err) {
    console.error('[media] Malformed Base64 image data:', err);
    throw new Error('ข้อมูล Base64 ของรูปภาพเสียหาย ไม่สามารถแปลงไฟล์ได้');
  }
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  const ext = mimeType.includes('png')
    ? 'png'
    : mimeType.includes('webp')
    ? 'webp'
    : 'jpg';
  return {
    blob: new Blob([bytes], { type: mimeType }),
    mimeType,
    ext,
  };
}

export interface SmartImageUploadResult {
  url: string;
  fileId?: string;
  uploadedToDrive: boolean;
  folderName?: string;
  fallbackError?: string;
}

/**
 * Smart image upload pipeline:
 * 1. Compresses the image cleanly client-side.
 * 2. If Google Drive is connected, uploads the image directly into the dedicated
 *    "Concert_App_Images" folder (and active concert subfolder) and returns the Drive link + fileId
 *    so main JSON state never bloats with raw Base64.
 * 3. If Google Drive is not connected (or Drive upload fails), seamlessly falls back to a
 *    compact local Data URL so the user's workflow is never blocked (and will auto-offload
 *    to Drive when saving a JSON backup later).
 */
export async function uploadImageWithDriveFallback(
  file: File,
  options?: {
    concertName?: string;
    labelPrefix?: string;
  }
): Promise<SmartImageUploadResult> {
  const compressedDataUrl = await compressImageFileToDataUrl(file);
  const driveState = getDriveConnectionState();

  if (driveState.connected && !driveState.needsReauth) {
    try {
      const { blob, mimeType, ext } = dataUrlToBlob(compressedDataUrl);
      const safePrefix = (options?.labelPrefix || 'Slip')
        .replace(/[^a-zA-Z0-9ก-๙_-]/g, '_')
        .slice(0, 40);
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
        now.getDate()
      ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
        now.getMinutes()
      ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
      const filename = `${safePrefix}_${stamp}.${ext}`;

      const uploaded = await uploadImageToDriveFolder({
        content: blob,
        filename,
        mimeType,
        concertName: options?.concertName,
        description: `Uploaded slip/image (${safePrefix})`,
      });

      return {
        url: uploaded.webViewLink,
        fileId: uploaded.id,
        uploadedToDrive: true,
        folderName: uploaded.folderName,
      };
    } catch (err: any) {
      console.warn('Drive folder image upload failed, falling back to local compressed data URL:', err);
      return {
        url: compressedDataUrl,
        uploadedToDrive: false,
        fallbackError: err?.message || 'ไม่สามารถอัปโหลดไปยังโฟลเดอร์ Google Drive ได้',
      };
    }
  }

  return {
    url: compressedDataUrl,
    uploadedToDrive: false,
  };
}
