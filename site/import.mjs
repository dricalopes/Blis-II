const maxFile = 20 * 1024 * 1024;
const decoder = new TextDecoder();
export const basename = name => name.replaceAll('\\', '/').split('/').at(-1);
export const fold = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function date(value) {
  const m = value?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!m) return null;
  const [, day, month, year] = m.map(Number);
  const y = year < 100 ? year + 2000 : year;
  const stamp = Date.UTC(y, month - 1, day);
  const d = new Date(stamp);
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? stamp : null;
}

export function parseChat(text) {
  const messages = [];
  for (const line of text.replace(/[\u200e\u200f\ufeff]/g, '').split(/\r?\n/)) {
    const match = line.match(/^\[?(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?(?:\]\s*|\s+-\s+)(.*)$/i);
    if (!match) {
      if (messages.length) messages.at(-1).text += '\n' + line;
      continue;
    }
    const [, day, hour, minute, second, meridiem, payload] = match;
    const stamp = date(day);
    const h = meridiem ? Number(hour) % 12 + (meridiem.toLowerCase() === 'pm' ? 12 : 0) : Number(hour);
    if (stamp === null || h > 23 || Number(minute) > 59 || Number(second ?? 0) > 59) continue;
    const parts = payload.match(/^(.+?):\s(.*)$/);
    messages.push({id:messages.length + 1, author:parts?.[1] ?? '', text:parts?.[2] ?? payload,
      at:stamp + (h * 3600 + Number(minute) * 60 + Number(second ?? 0)) * 1000,
      time:day + ' ' + String(h).padStart(2,'0') + ':' + minute});
  }
  return messages.map(m => ({...m, text:m.text.trim(), files:[...new Set(
    m.text.split('\n').flatMap(line => {
      const attached = line.match(/(?:<anexado:|<attached:)\s*([^>]+)>/i) ??
        line.match(/^([^:<>;=]+?\.[a-z0-9]{2,5})\s*(?:\((?:arquivo anexado|file attached|anexo)\))?\s*$/i);
      return attached ? [basename(attached[1].trim())] : [];
    })
  )]}));
}

export async function attachment(name, bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return {name, hash, blob:new Blob([bytes], {type:/\.pdf$/i.test(name) ? 'application/pdf' : 'application/octet-stream'}),
    text:/\.txt$/i.test(name) ? decoder.decode(bytes) : ''};
}

export async function unpack(file) {
  if (file.size > maxFile) throw new Error('Arquivo acima de 20 MB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!/\.zip$/i.test(file.name)) return {name:file.name, bytes, entries:[]};
  const view = new DataView(bytes.buffer);
  const u16 = p => view.getUint16(p, true);
  const u32 = p => view.getUint32(p, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && !(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length)) end--;
  if (end < Math.max(0, bytes.length - 65557) || u16(end + 4) || u16(end + 6) || u16(end + 10) > 100) throw new Error('ZIP inválido ou com mais de 100 entradas.');
  const entries = [];
  let p = u32(end + 16), total = 0;
  for (let n = 0; n < u16(end + 10); n++) {
    if (p + 46 > end || u32(p) !== 0x02014b50 || (u16(p + 8) & 1)) throw new Error('ZIP inválido ou criptografado.');
    const method = u16(p + 10), compressed = u32(p + 20), size = u32(p + 24), offset = u32(p + 42);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + u16(p + 28)));
    p += 46 + u16(p + 28) + u16(p + 30) + u16(p + 32);
    if (!basename(name)) continue;
    total += size;
    if (total > maxFile || offset + 30 > bytes.length || u32(offset) !== 0x04034b50) throw new Error('ZIP inválido ou acima de 20 MB descompactado.');
    const start = offset + 30 + u16(offset + 26) + u16(offset + 28);
    if (start + compressed > bytes.length) throw new Error('Entrada ZIP truncada.');
    let data = bytes.subarray(start, start + compressed);
    if (method === 8) {
      const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      data = new Uint8Array(size);
      let written = 0;
      for (;;) {
        const {done, value} = await reader.read();
        if (done) break;
        if (written + value.length > size) { await reader.cancel(); throw new Error('Tamanho ZIP inválido.'); }
        data.set(value, written);
        written += value.length;
      }
      if (written !== size) throw new Error('Entrada ZIP truncada.');
    } else if (method !== 0 || data.length !== size) throw new Error('Compressão ZIP não suportada.');
    entries.push({name:basename(name), bytes:data});
  }
  const chats = entries.filter(e => /\.txt$/i.test(e.name) && parseChat(decoder.decode(e.bytes)).length);
  if (chats.length !== 1) throw new Error('O ZIP deve conter exatamente uma conversa WhatsApp em TXT.');
  return {...chats[0], entries:entries.filter(entry => entry !== chats[0])};
}
