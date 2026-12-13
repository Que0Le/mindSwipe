// WAV (16-bit PCM) → MP3, mono 64 kbit/s, into ../media; lengths into ../media/durations.json.
// Usage: node mp3.mjs ssml/*.wav   (needs: npm i @breezystack/lamejs)
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { Mp3Encoder } from "@breezystack/lamejs";

const OUT = new URL("../media/", import.meta.url);
const DUR = new URL("durations.json", OUT);
const durations = existsSync(DUR) ? JSON.parse(readFileSync(DUR, "utf8")) : {};

for (const file of process.argv.slice(2)) {
  const buf = readFileSync(file);
  let off = 12, fmt, data;
  while (off < buf.length) {
    const id = buf.toString("ascii", off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === "fmt ") fmt = { ch: buf.readUInt16LE(off + 10), rate: buf.readUInt32LE(off + 12), bits: buf.readUInt16LE(off + 22) };
    if (id === "data") data = buf.subarray(off + 8, off + 8 + size);
    off += 8 + size + (size & 1);
  }
  if (!fmt || !data || fmt.bits !== 16) throw new Error(`${file}: not 16-bit PCM`);
  const all = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
  const mono = new Int16Array(all.length / fmt.ch);
  for (let i = 0; i < mono.length; i++) mono[i] = all[i * fmt.ch];
  const enc = new Mp3Encoder(1, fmt.rate, 64);
  const out = [];
  for (let i = 0; i < mono.length; i += 1152) out.push(enc.encodeBuffer(mono.subarray(i, i + 1152)));
  out.push(enc.flush());
  const name = basename(file, ".wav");
  writeFileSync(new URL(`${name}.mp3`, OUT), Buffer.concat(out.map((b) => Buffer.from(b))));
  durations[`${name}.mp3`] = Math.round((mono.length / fmt.rate) * 1000);
  console.log(`${name}.mp3: ${(mono.length / fmt.rate).toFixed(1)} s, ${fmt.rate} Hz`);
}
writeFileSync(DUR, JSON.stringify(durations, null, 2) + "\n");
