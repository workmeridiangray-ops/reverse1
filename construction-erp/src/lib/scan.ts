import net from 'node:net';
import { AppError } from './db';
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
/**
 * Malware screening hook. Always blocks the EICAR test signature. If CLAMD_HOST is set, streams the file to a ClamAV daemon (INSTREAM).
 * SCAN_REQUIRED=true makes uploads fail closed when the scanner is unreachable.
 */
export async function scanUpload(data: Buffer): Promise<void> {
  if (data.includes(Buffer.from(EICAR))) throw new AppError('This file was blocked because it looks like malware.', 'upload');
  const host = process.env.CLAMD_HOST; const required = process.env.SCAN_REQUIRED === 'true';
  if (!host) { if (required) throw new AppError('Virus scanning is required but not configured. Contact your administrator.', 'upload'); return; }
  try {
    const res = await new Promise<string>((resolve, reject) => {
      const s = net.connect(Number(process.env.CLAMD_PORT ?? 3310), host); let out = '';
      s.setTimeout(15000, () => { s.destroy(); reject(new Error('timeout')); });
      s.on('error', reject); s.on('data', d => (out += d)); s.on('close', () => resolve(out));
      s.write('zINSTREAM\0');
      for (let i = 0; i < data.length; i += 65536) { const c = data.subarray(i, i + 65536); const l = Buffer.alloc(4); l.writeUInt32BE(c.length); s.write(l); s.write(c); }
      s.write(Buffer.alloc(4)); 
    });
    if (/FOUND/.test(res)) throw new AppError('This file was blocked because it looks like malware.', 'upload');
  } catch (e) { if (e instanceof AppError) throw e; if (required) throw new AppError('The virus scanner is unavailable, so the upload was refused. Try again shortly.', 'upload'); }
}
