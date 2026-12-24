// Gilas: a realistic picture of the signed-in person wearing a look, made by FLUX.2 klein on Cloudflare Workers AI.
// The Cloudflare token stays here on the server (secrets CF_TOKEN and CF_ACCOUNT). Only people with an account can call it.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
};
const answer = (body: Record<string, unknown>) => new Response(JSON.stringify(body), { headers });
const MODELS: Record<string, string> = { best: '@cf/black-forest-labs/flux-2-klein-9b', quick: '@cf/black-forest-labs/flux-2-klein-4b' };
const picture = (data: unknown) => {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(data ?? ''));
  if (!m || m[2].length > 900_000) return null;
  return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: 'image/' + m[1] });
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') return answer({ code: 'bad_request' });
  const token = Deno.env.get('CF_TOKEN')?.trim(), account = Deno.env.get('CF_ACCOUNT')?.trim();
  const login = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: { user } } = await db.auth.getUser(login);
  if (!user) return answer({ code: 'sign_in_first' });
  if (!token || !account) return answer({ code: 'not_set_up' });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return answer({ code: 'bad_request' }); }
  // each clothes picture shows one or two pieces, described in its name: "the camel coat (left) and the white shirt (right)"
  const person = picture(body.person), clothes = (Array.isArray(body.clothes) ? body.clothes : []).slice(0, 3).map((c: Record<string, unknown>) => ({ image: picture(c?.image), name: String(c?.name ?? '').replace(/[^\p{L}\p{N} ,()'-]/gu, '').slice(0, 200) }));
  if (!person || !clothes.length || clothes.some(c => !c.image)) return answer({ code: 'bad_request' });

  const form = new FormData();
  form.append('prompt', `Realistic full-body fashion catalogue photo of the same adult person as in image 0. It is clearly the same person: identical face, eyes, eyebrows, nose, lips, hairstyle, hair length, hair colour and skin tone. The person stands relaxed facing the camera with a soft natural expression, whole body visible from head to shoes, natural proportions. The person is wearing ${clothes.map((c, i) => `${c.name} from image ${i + 1}`).join('; ')}. Keep the colour, pattern, shape and length of every garment exactly as in its image, fitted naturally on the body with real folds. No other clothes or accessories. Plain light grey studio background, soft even light, sharp focus, no text.`);
  form.append('width', '768'); form.append('height', '1152');
  form.append('input_image_0', person, 'person.jpg');
  clothes.forEach((c, i) => form.append(`input_image_${i + 1}`, c.image!, `clothes-${i + 1}.jpg`));
  try {
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODELS[String(body.quality)] ?? MODELS.best}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(100_000) });
    const out = await r.json().catch(() => ({})), image = out?.result?.image ?? out?.image;
    if (r.ok && image) return answer({ code: 'ok', image });
    const why = JSON.stringify(out?.errors ?? '').slice(0, 300);
    console.error(r.status, why);
    return answer({ code: r.status === 429 || /neuron|allocation/i.test(why) ? 'used_up' : r.status === 401 || r.status === 403 ? 'wrong_key' : 'failed' });
  } catch (e) { console.error(String(e)); return answer({ code: 'failed' }); }
});
