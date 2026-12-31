export type PurchaseItem = {
  id: string;
  name: string;
  purpose: string;
  url: string;
  photo: string;
};

export function purchaseLink(value: string): string {
  if (!value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw new Error();
    return url.href;
  } catch { throw new Error("구매 링크는 http:// 또는 https://로 시작하는 올바른 주소를 입력해주세요."); }
}

export function purchasePayload(name: string, purpose: string, url: string, photo = "") {
  if (!name.trim()) throw new Error("제품 이름을 입력해주세요.");
  if (!purpose.trim()) throw new Error("구매 목적을 입력해주세요.");
  if (name.trim().length > 100 || purpose.trim().length > 2000 || url.length > 2000) throw new Error("제품명은 100자, 구매 목적과 링크는 2,000자 이내로 입력해주세요.");
  if (photo && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo) || photo.length > 350000)) throw new Error("사진을 다시 선택해주세요.");
  return { name: name.trim(), purpose: purpose.trim(), url: purchaseLink(url), photo };
}

/** 작은 JPEG를 같은 문서에 저장하므로 구매 완료 시 사진도 함께 삭제된다. */
export async function preparePurchasePhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("JPG, PNG, WebP 사진만 올릴 수 있습니다.");
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error("사진은 5MB 이하로 선택해주세요.");
  const image = await createImageBitmap(file).catch(() => { throw new Error("사진을 읽지 못했습니다. 다른 사진을 선택해주세요."); });
  try {
    const ratio = Math.min(1, 1200 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * ratio));
    canvas.height = Math.max(1, Math.round(image.height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("사진을 처리하지 못했습니다.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6, 0.4, 0.25]) {
      const result = canvas.toDataURL("image/jpeg", quality);
      if (result.length <= 350000) return result;
    }
    throw new Error("사진 용량이 큽니다. 작은 사진을 선택해주세요.");
  } finally { image.close(); }
}
