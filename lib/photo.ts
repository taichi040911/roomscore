/** 長い辺の大きさ。採点に十分で、送る量は 1 枚 500KB 以下になる */
const MAX_SIDE = 1280;

/**
 * 写真を小さい JPEG にする。スマホの写真はそのままだと大きすぎて送れないことがある（サーバの上限は 4.5MB）。
 * 描き直すので、撮影場所などの情報も消える。
 */
export const shrinkPhoto = async (file: File): Promise<string> => {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
};
