/**
 * Client-side audio normalization, AIFF/AIFF-C -> WAV conversion, and
 * AudioBuffer -> WAV encoding for universal cross-browser playback.
 */

function readAscii(view: DataView, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function decodeExtended80(view: DataView, offset: number): number {
  const exponent = view.getUint16(offset, false) & 0x7fff;
  const hiMantissa = view.getUint32(offset + 2, false);
  const loMantissa = view.getUint32(offset + 6, false);
  if (exponent === 0 && hiMantissa === 0 && loMantissa === 0) return 44100;
  if (exponent === 0x7fff) return 44100;
  const exp = exponent - 16383;
  const f = hiMantissa * Math.pow(2, exp - 31) + loMantissa * Math.pow(2, exp - 63);
  return Math.round(f) || 44100;
}

function writeWavHeader(
  view: DataView,
  sampleRate: number,
  channels: number,
  dataByteLength: number
) {
  const writeTag = (offset: number, tag: string) => {
    for (let i = 0; i < 4; i++) view.setUint8(offset + i, tag.charCodeAt(i));
  };
  writeTag(0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeTag(8, "WAVE");
  writeTag(12, "fmt ");
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true); // byte rate
  view.setUint16(32, channels * 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeTag(36, "data");
  view.setUint32(40, dataByteLength, true);
}

/**
 * Converts an AIFF or AIFF-C (NONE, twos, sowt, fl32) ArrayBuffer into a
 * standard 16-bit PCM WAV Blob playable in all modern browsers.
 */
export function aiffToWavBlob(buffer: ArrayBuffer): Blob | null {
  if (buffer.byteLength < 12) return null;
  const view = new DataView(buffer);
  const formTag = readAscii(view, 0, 4);
  const formType = readAscii(view, 8, 4);
  if (formTag !== "FORM" || (formType !== "AIFF" && formType !== "AIFC")) {
    return null;
  }

  let channels = 0;
  let sampleFrames = 0;
  let sampleSize = 0;
  let sampleRate = 44100;
  let compressionType = "NONE";
  let ssndDataStart = -1;
  let ssndDataEnd = -1;

  let offset = 12;
  while (offset + 8 <= view.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, false);
    const bodyStart = offset + 8;

    if (chunkId === "COMM" && bodyStart + 18 <= view.byteLength) {
      channels = view.getUint16(bodyStart, false);
      sampleFrames = view.getUint32(bodyStart + 2, false);
      sampleSize = view.getUint16(bodyStart + 6, false);
      sampleRate = decodeExtended80(view, bodyStart + 8);
      if (formType === "AIFC" && chunkSize >= 22 && bodyStart + 22 <= view.byteLength) {
        compressionType = readAscii(view, bodyStart + 18, 4);
      }
    } else if (chunkId === "SSND" && bodyStart + 8 <= view.byteLength) {
      const ssndOffset = view.getUint32(bodyStart, false);
      ssndDataStart = bodyStart + 8 + ssndOffset;
      ssndDataEnd = Math.min(view.byteLength, bodyStart + chunkSize);
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (!channels || !sampleFrames || !sampleSize || ssndDataStart < 0) {
    return null;
  }

  const bytesPerSample = Math.ceil(sampleSize / 8);
  const totalSamples = Math.min(
    sampleFrames * channels,
    Math.floor((ssndDataEnd - ssndDataStart) / bytesPerSample)
  );
  if (totalSamples <= 0) return null;

  const isFloat32 =
    compressionType.toLowerCase() === "fl32" ||
    compressionType === "FL32";
  const isLittleEndian = compressionType === "sowt";
  const isSupportedPcm =
    compressionType === "NONE" ||
    compressionType === "twos" ||
    compressionType === "sowt";

  if (!isFloat32 && !isSupportedPcm) {
    return null;
  }

  const dataByteLength = totalSamples * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const wavView = new DataView(wavBuffer);
  writeWavHeader(wavView, sampleRate, channels, dataByteLength);

  let inPos = ssndDataStart;
  let outPos = 44;

  for (let i = 0; i < totalSamples; i++) {
    let sample16 = 0;
    if (isFloat32 && bytesPerSample === 4) {
      const f = view.getFloat32(inPos, isLittleEndian);
      const clamped = Math.max(-1, Math.min(1, Number.isFinite(f) ? f : 0));
      sample16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    } else if (bytesPerSample === 1) {
      sample16 = view.getInt8(inPos) * 256;
    } else if (bytesPerSample === 2) {
      sample16 = view.getInt16(inPos, isLittleEndian);
    } else if (bytesPerSample === 3) {
      const b0 = view.getUint8(inPos);
      const b1 = view.getUint8(inPos + 1);
      const b2 = view.getUint8(inPos + 2);
      const top16 = isLittleEndian ? (b2 << 8) | b1 : (b0 << 8) | b1;
      sample16 = top16 >= 0x8000 ? top16 - 0x10000 : top16;
    } else if (bytesPerSample === 4) {
      const s32 = view.getInt32(inPos, isLittleEndian);
      sample16 = s32 >> 16;
    }

    wavView.setInt16(outPos, sample16, true);
    inPos += bytesPerSample;
    outPos += 2;
  }

  return new Blob([wavBuffer], { type: "audio/wav" });
}

/**
 * Encodes a browser AudioBuffer into a 16-bit PCM WAV Blob.
 */
export function audioBufferToWavBlob(audioBuffer: AudioBuffer): Blob {
  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const sampleRate = audioBuffer.sampleRate;
  const dataByteLength = length * channels * 2;
  const wavBuffer = new ArrayBuffer(44 + dataByteLength);
  const wavView = new DataView(wavBuffer);
  writeWavHeader(wavView, sampleRate, channels, dataByteLength);

  const channelArrays: Float32Array[] = [];
  for (let c = 0; c < channels; c++) {
    channelArrays.push(audioBuffer.getChannelData(c));
  }

  let outPos = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, channelArrays[c][i]));
      wavView.setInt16(
        outPos,
        s < 0 ? Math.round(s * 32768) : Math.round(s * 32767),
        true
      );
      outPos += 2;
    }
  }

  return new Blob([wavBuffer], { type: "audio/wav" });
}

/**
 * Normalizes an audio File/Blob before upload by sniffing magic bytes
 * (so misnamed AIFF/AIFF-C, M4A, WAV, etc. get converted or typed accurately).
 */
export async function normalizeAudioForUpload(
  file: Blob,
  filename = "recording.webm"
): Promise<{ blob: Blob; ext: string; contentType: string }> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  if (buffer.byteLength >= 12) {
    const tag0 = readAscii(view, 0, 4);
    const tag8 = readAscii(view, 8, 4);

    if (tag0 === "FORM" && (tag8 === "AIFF" || tag8 === "AIFC")) {
      const wavBlob = aiffToWavBlob(buffer);
      if (wavBlob) {
        return { blob: wavBlob, ext: "wav", contentType: "audio/wav" };
      }
    }

    if (tag0 === "RIFF" && tag8 === "WAVE") {
      return { blob: file, ext: "wav", contentType: "audio/wav" };
    }

    if (tag0 === "OggS") {
      return { blob: file, ext: "ogg", contentType: "audio/ogg" };
    }

    if (tag0 === "fLaC") {
      return { blob: file, ext: "flac", contentType: "audio/flac" };
    }

    if (readAscii(view, 4, 4) === "ftyp") {
      return { blob: file, ext: "m4a", contentType: "audio/mp4" };
    }

    if (
      bytes[0] === 0x1a &&
      bytes[1] === 0x45 &&
      bytes[2] === 0xdf &&
      bytes[3] === 0xa3
    ) {
      return { blob: file, ext: "webm", contentType: "audio/webm" };
    }

    if (
      readAscii(view, 0, 3) === "ID3" ||
      (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
    ) {
      return { blob: file, ext: "mp3", contentType: "audio/mpeg" };
    }
  }

  const ext = filename.split(".").pop()?.toLowerCase() || "mp3";
  const mimeByExt: Record<string, string> = {
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    m4a: "audio/mp4",
    mp4: "audio/mp4",
    webm: "audio/webm",
    flac: "audio/flac",
    aac: "audio/aac",
  };
  return {
    blob: file,
    ext,
    contentType: file.type || mimeByExt[ext] || "audio/mpeg",
  };
}
