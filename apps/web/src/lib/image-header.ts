export interface ImageInfo {
  type: 'png' | 'gif' | 'jpeg';
  width: number;
  height: number;
}

/**
 * Reads an image's type and dimensions from its first bytes — no image
 * library needed. Covers PNG, GIF and JPEG. Kept in step with the
 * getImageInfo() the image-info lab gives students (src/labs/image-info.ts),
 * so a check can verify the JSON their function wrote.
 */
export function getImageInfo(b: Uint8Array): ImageInfo | null {
  if (!b || b.length < 10) return null; // empty or too short to be an image
  // PNG: 8-byte signature, then the IHDR chunk with width and height.
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return {
      type: 'png',
      width: view.getUint32(16),
      height: view.getUint32(20),
    };
  }
  // GIF: "GIF8", then width and height as little-endian 16-bit numbers.
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) {
    return {
      type: 'gif',
      width: b[6] | (b[7] << 8),
      height: b[8] | (b[9] << 8),
    };
  }
  // JPEG: walk the segments until a "start of frame" (SOF) marker.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 8 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      if (marker === 0xff) {
        i++; // padding byte
        continue;
      }
      const isSof =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker);
      if (isSof) {
        return {
          type: 'jpeg',
          height: (b[i + 5] << 8) | b[i + 6],
          width: (b[i + 7] << 8) | b[i + 8],
        };
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
  }
  return null;
}
