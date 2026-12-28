const TEXT = /\.(txt|md|csv|json|js|jsx|ts|tsx|py|html|css|sql)$/i;

const asDataUrl = blob => new Promise((ok, no) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => no(new Error("File gagal dibaca."));
  r.readAsDataURL(blob);
});

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise(ok => canvas.toBlob(ok, "image/jpeg", 0.82));
}

export async function readAttachment(file) {
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
    const blob = await shrink(file);
    return { kind: "image", name: file.name, blob, data: await asDataUrl(blob) };
  }
  if (file.type === "application/pdf") {
    if (file.size > 2 * 1024 * 1024) throw new Error("PDF maksimal 2 MB.");
    return { kind: "pdf", name: file.name, data: await asDataUrl(file) };
  }
  if (TEXT.test(file.name)) {
    if (file.size > 200 * 1024) throw new Error("File teks maksimal 200 KB.");
    return { kind: "text", name: file.name, data: await file.text() };
  }
  throw new Error("Format belum didukung. Gunakan gambar, PDF, atau file teks.");
}
export async function forEdit(blob) {
  const bitmap = await createImageBitmap(blob);
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = Math.min(1, 511 / long);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const size = n => Math.max(256, Math.round((n * 1024) / long / 16) * 16);
  return {
    image: canvas.toDataURL("image/jpeg", 0.9),
    width: size(bitmap.width),
    height: size(bitmap.height)
  };
}
