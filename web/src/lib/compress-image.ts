// Shrink a camera photo in the browser until it fits the 1 MB upload limit.
// PDFs and files already under the limit are returned unchanged.
export const UPLOAD_LIMIT = 1024 * 1024;

export async function fitUpload(file: File): Promise<File> {
  if (file.size <= UPLOAD_LIMIT) return file;
  if (!file.type.startsWith("image/")) throw new Error("This file is larger than 1 MB. Please choose a smaller file.");

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("We couldn’t read this photo. Please choose a JPG or PNG image.");
  });

  for (const maxSide of [2000, 1600, 1200, 900]) {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.72, 0.6, 0.5]) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
      if (blob && blob.size <= UPLOAD_LIMIT) {
        bitmap.close();
        return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
      }
    }
  }
  bitmap.close();
  throw new Error("This photo is too large even after compressing. Please take a new photo.");
}
