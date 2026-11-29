const MAX_SIDE = 600;
const JPEG_QUALITY = 0.82;

export type LoadedPhoto = { dataUrl: string; width: number; height: number };

/** 读入实物照片并压缩到本地可承受的尺寸，坐标仍按归一化 0..1 记录。 */
export function loadPhotoFile(file: File): Promise<LoadedPhoto> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('请选择图片文件'));
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = window.document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context) {
        URL.revokeObjectURL(url);
        reject(new Error('浏览器不支持画布处理'));
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve({ dataUrl: canvas.toDataURL('image/jpeg', JPEG_QUALITY), width, height });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('照片无法解码，可能不是受支持的图片格式'));
    };
    image.src = url;
  });
}
