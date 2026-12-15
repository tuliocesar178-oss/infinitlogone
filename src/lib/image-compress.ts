/**
 * Shrinks phone photos in the browser before upload. Phones produce 4–12 MB
 * images; a 1600 px JPEG keeps the vehicle recognisable and loads quickly on
 * slow mobile connections. Browser-only: call from event handlers.
 */
export interface CompressedImage {
  blob: Blob;
  type: 'image/jpeg' | 'image/png' | 'image/webp';
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressImage(file: File, maxSide = 1600, quality = 0.82): Promise<CompressedImage> {
  const original: CompressedImage = { blob: file, type: file.type as CompressedImage['type'] };
  let bitmap: ImageBitmap;
  try {
    // Honour the EXIF rotation so portrait phone photos are not saved sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return original;
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return original;
    // JPEG has no transparency: paint white so PNG cut-outs do not turn black.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await canvasBlob(canvas, 'image/jpeg', quality);
    if (!blob || blob.type !== 'image/jpeg') return original;
    // Keep the original when it is already small and optimisation would not help.
    if (scale === 1 && blob.size >= file.size) return original;
    return { blob, type: 'image/jpeg' };
  } finally {
    bitmap.close();
  }
}
