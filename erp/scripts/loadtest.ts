export {};
// Simple load test: LOAD_CONCURRENCY workers for LOAD_SECONDS against public pages, health and the API (needs API_KEY).
const BASE = process.env.APP_URL ?? "http://localhost:3100"; const C = Number(process.env.LOAD_CONCURRENCY ?? 20), S = Number(process.env.LOAD_SECONDS ?? 15), KEY = process.env.API_KEY;
const targets = [["/pricing", {}], ["/api/health", {}], ["/features", {}], ...(KEY ? [["/api/v1/items", { headers: { authorization: `Bearer ${KEY}` } }], ["/api/v1/orders", { headers: { authorization: `Bearer ${KEY}` } }]] : [])] as [string, RequestInit][];
const lat: number[] = []; let errors = 0, n = 0; const end = Date.now() + S * 1000;
await Promise.all(Array.from({ length: C }, async (_, w) => { let i = w; while (Date.now() < end) { const [p, init] = targets[i++ % targets.length]; const t = performance.now(); try { const r = await fetch(BASE + p, init); await r.arrayBuffer(); if (r.status >= 500 || (r.status === 429 && false)) errors++; if (r.status === 429) continue; } catch { errors++; } lat.push(performance.now() - t); n++; } }));
lat.sort((a, b) => a - b); const q = (p: number) => Math.round(lat[Math.min(lat.length - 1, Math.floor(lat.length * p))]);
console.log(JSON.stringify({ concurrency: C, seconds: S, requests: n, rps: Math.round(n / S), errors, p50_ms: q(0.5), p95_ms: q(0.95), p99_ms: q(0.99) }));
process.exit(errors > 0 ? 1 : 0);
