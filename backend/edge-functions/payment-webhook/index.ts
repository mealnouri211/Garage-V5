// TEMPLATE – NOT TESTED against a live payment gateway. Supabase Edge Function (Deno).
// A payment gateway (K-Net via MyFatoorah / Tap / your bank, Deema, Taly, Apple Pay) calls this URL when a customer has paid.
// It must (1) prove the call really came from the gateway, (2) check the amount, (3) record the payment. Only then is the order marked paid
// (the database trigger in schema.sql does the marking). Every gateway has its own payload and signature format: the three parts marked
// "ADAPT" below are the only gateway-specific code. Ask the gateway for its webhook documentation and a test account first.
//
// Secrets (set with:  supabase secrets set PAYMENT_WEBHOOK_SECRET=...  — never put them in the website files):
//   PAYMENT_WEBHOOK_SECRET   shared secret the gateway signs with
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   provided automatically inside Supabase functions
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hmac(secret: string, body: string) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(body)));
}
// constant-time comparison so the signature cannot be guessed byte by byte
function same(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method not allowed', { status: 405 });
  const raw = await req.text();

  // 1) ADAPT: where the gateway puts its signature, and how it computes it.
  const sent = (req.headers.get('x-signature') ?? '').toLowerCase();
  const expected = await hmac(Deno.env.get('PAYMENT_WEBHOOK_SECRET') ?? '', raw);
  if (!sent || !same(sent, expected)) return new Response('bad signature', { status: 401 });

  // 2) ADAPT: map the gateway's JSON to these four fields.
  const p = JSON.parse(raw);
  const evt = { jobId: String(p.order_id), ref: String(p.transaction_id), amount: Number(p.amount), status: p.status === 'PAID' ? 'paid' : p.status === 'REFUNDED' ? 'refunded' : 'failed' };
  if (!evt.jobId || !evt.ref || !Number.isFinite(evt.amount)) return new Response('bad payload', { status: 400 });

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // 3) The amount paid must equal the order total (stops "paid 1 KD for a 500 KD order").
  const { data: job } = await db.from('jobs').select('id,total').eq('id', evt.jobId).single();
  if (!job) return new Response('unknown order', { status: 404 });
  if (evt.status === 'paid' && Math.abs(Number(job.total) - evt.amount) > 0.001) {
    await db.from('payments').insert({ job_id: job.id, provider: 'gateway', provider_ref: evt.ref, amount: evt.amount, status: 'failed', raw: p });
    return new Response('amount mismatch', { status: 422 });
  }

  // The unique (provider, provider_ref) rule in the database makes a repeated call harmless (a replay returns 200 without changing anything).
  const { error } = await db.from('payments').upsert(
    { job_id: job.id, provider: 'gateway', provider_ref: evt.ref, amount: evt.amount, status: evt.status, raw: p },
    { onConflict: 'provider,provider_ref' },
  );
  if (error) return new Response('db error', { status: 500 });
  return new Response('ok');
});
