// Read entries of a ZIP/ZIP64 file without loading the whole archive: central directory via Blob.slice,
// entry data inflated with the browser's DecompressionStream (FR-03).

export interface BlobLike {
  size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface ZipEntry {
  path: string;
  method: number; // 0 = stored, 8 = deflate
  compSize: number;
  size: number;
  localOffset: number;
}

const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);
const u64 = (d: DataView, o: number) => Number(d.getBigUint64(o, true));

export async function listZip(file: BlobLike): Promise<ZipEntry[]> {
  const tailLen = Math.min(file.size, 66_000);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) {
    if (u32(tail, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a ZIP file (end of central directory not found).");
  let count = u16(tail, eocd + 10);
  let cdSize = u32(tail, eocd + 12);
  let cdOffset = u32(tail, eocd + 16);
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    if (eocd < 20 || u32(tail, eocd - 20) !== 0x07064b50) {
      throw new Error("ZIP64 end of central directory locator not found.");
    }
    const z64Off = u64(tail, eocd - 12);
    const z64 = new DataView(await file.slice(z64Off, z64Off + 56).arrayBuffer());
    if (z64.byteLength < 56 || u32(z64, 0) !== 0x06064b50) {
      throw new Error("Invalid ZIP64 end of central directory.");
    }
    if (count === 0xffff) count = u64(z64, 32);
    if (cdSize === 0xffffffff) cdSize = u64(z64, 40);
    if (cdOffset === 0xffffffff) cdOffset = u64(z64, 48);
  }
  const cd = new DataView(await file.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  const out: ZipEntry[] = [];
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.byteLength; i++) {
    if (u32(cd, p) !== 0x02014b50) break;
    const method = u16(cd, p + 10);
    let compSize = u32(cd, p + 20);
    let size = u32(cd, p + 24);
    const nLen = u16(cd, p + 28);
    const xLen = u16(cd, p + 30);
    const cLen = u16(cd, p + 32);
    let localOffset = u32(cd, p + 42);
    if (size === 0xffffffff || compSize === 0xffffffff || localOffset === 0xffffffff) {
      let ex = p + 46 + nLen;
      const exEnd = ex + xLen;
      while (ex + 4 <= exEnd) {
        const tag = u16(cd, ex);
        const len = u16(cd, ex + 2);
        if (tag === 0x0001) {
          let eo = ex + 4;
          const end = eo + len;
          if (size === 0xffffffff && eo + 8 <= end) { size = u64(cd, eo); eo += 8; }
          if (compSize === 0xffffffff && eo + 8 <= end) { compSize = u64(cd, eo); eo += 8; }
          if (localOffset === 0xffffffff && eo + 8 <= end) { localOffset = u64(cd, eo); }
          break;
        }
        ex += 4 + len;
      }
    }
    const path = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nLen));
    if (!path.endsWith("/")) out.push({ path, method, compSize, size, localOffset });
    p += 46 + nLen + xLen + cLen;
  }
  return out;
}

async function inflateRaw(data: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Response(stream).arrayBuffer();
}

/** A ZIP entry that behaves like a File for the engine (size, slice, arrayBuffer). */
export class ZipEntryFile implements BlobLike {
  readonly size: number;
  private zip: BlobLike;
  private e: ZipEntry;
  constructor(zip: BlobLike, e: ZipEntry) {
    this.zip = zip;
    this.e = e;
    this.size = e.size;
  }
  async arrayBuffer(): Promise<ArrayBuffer> {
    const head = new DataView(await this.zip.slice(this.e.localOffset, this.e.localOffset + 30).arrayBuffer());
    if (u32(head, 0) !== 0x04034b50) throw new Error(`Damaged ZIP entry: ${this.e.path}`);
    const start = this.e.localOffset + 30 + u16(head, 26) + u16(head, 28);
    const raw = await this.zip.slice(start, start + this.e.compSize).arrayBuffer();
    if (this.e.method === 0) return raw;
    if (this.e.method === 8) return inflateRaw(raw);
    throw new Error(`Unsupported compression in ${this.e.path}`);
  }
  slice(start = 0, end = this.size) {
    return { arrayBuffer: async () => (await this.arrayBuffer()).slice(Math.max(0, start), Math.min(this.size, end)) };
  }
}
