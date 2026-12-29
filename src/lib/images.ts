export interface ImageData64 { type: 'image/jpeg'; data: string }

export const MAX_IMAGES = 6;
const LONG_EDGE = 1568; // the model gains nothing from more
const SLICE_WIDTH = 800;

/**
 * Shrinks pictures before upload: cost grows with the pixel count. Tall scrolling
 * screenshots are cut into slices, as shrinking them whole would make the text unreadable.
 */
export async function prepareImages(files: File[]): Promise<ImageData64[]> {
  const out: ImageData64[] = [];
  for (const file of files) {
    const image = await createImageBitmap(file).catch(() => { throw new Error(`"${file.name}" açılamadı. Başka bir görüntü seç.`); });
    const tall = image.height / image.width > 2.5;
    const scale = Math.min(1, tall ? SLICE_WIDTH / image.width : LONG_EDGE / Math.max(image.width, image.height));
    const width = Math.round(image.width * scale);
    const height = Math.round(image.height * scale);
    const step = LONG_EDGE - 100; // slices overlap, so no line is cut in half in both
    const count = height <= LONG_EDGE ? 1 : Math.ceil((height - 100) / step);
    for (let i = 0; i < count; i++) {
      const top = i * step;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.min(LONG_EDGE, height - top);
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, -top, width, height);
      out.push({ type: 'image/jpeg', data: canvas.toDataURL('image/jpeg', 0.8).split(',')[1]! });
    }
    image.close();
  }
  if (out.length > MAX_IMAGES) throw new Error('Bu kadar görüntü tek seferde okunamaz. Daha az ya da daha kısa ekran görüntüsü seç.');
  return out;
}
