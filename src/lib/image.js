/* Pictures are redrawn small, so they fit in browser storage. Rejects if the file is not a readable image. */
function redraw(file, draw, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      draw(img, canvas);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('not an image'));
    };
    img.src = url;
  });
}

/* Profile picture: the middle of the photo, as a 256 pixel square */
export const cropSquare = (file) =>
  redraw(
    file,
    (img, canvas) => {
      const size = Math.min(img.width, img.height);
      canvas.width = canvas.height = 256;
      canvas
        .getContext('2d')
        .drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 256, 256);
    },
    0.85,
  );

/* Chat photo: at most 900 pixels on its longer side */
export const shrinkPhoto = (file) =>
  redraw(
    file,
    (img, canvas) => {
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      canvas.width = Math.max(1, img.width * scale);
      canvas.height = Math.max(1, img.height * scale);
      const pen = canvas.getContext('2d');
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    },
    0.75,
  );

/* For the AI that reads a product name: large enough for the words on a screenshot. Drawing it again also leaves out
   what a camera hides in a photo, such as the place. */
export async function photoToRead(src) {
  const img = await openPhoto(src);
  const scale = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/* Loads a picture from its address. Rejects if it is not a readable image. */
export function openPhoto(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.naturalWidth ? resolve(img) : reject(new Error('not an image')));
    img.onerror = () => reject(new Error('not an image'));
    img.src = src;
  });
}

/* Product photo: the chosen square of an opened picture, at most 1200 pixels wide. Gives the address of the new picture. */
export function cropPhoto(img, left, top, side) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.max(1, Math.min(1200, Math.round(side)));
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(img, left, top, side, side, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(URL.createObjectURL(blob)), 'image/jpeg', 0.9);
  });
}
