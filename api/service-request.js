// Vercel server-side function. Never expose the intake secret to browsers.
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!['https://konnenelectrical.com','https://www.konnenelectrical.com'].includes(req.headers.origin)) return res.status(403).json({error:'Origin not allowed'});
  const { WORKFORGE_API_URL, KONNEN_INTAKE_SECRET, TURNSTILE_SECRET_KEY, KONNEN_INTAKE_ENABLED } = process.env;
  if (KONNEN_INTAKE_ENABLED !== 'true' || !WORKFORGE_API_URL || !KONNEN_INTAKE_SECRET || !TURNSTILE_SECRET_KEY) return res.status(503).json({error:'Online intake unavailable'});
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body || typeof body !== 'object' || JSON.stringify(body).length > 18000) return res.status(400).json({error:'Invalid request'});
    const { captcha, ...request } = body;
    if (typeof captcha !== 'string' || !captcha || captcha.length > 2048) return res.status(400).json({error:'Verification required'});
    const verified = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method:'POST', body:new URLSearchParams({secret:TURNSTILE_SECRET_KEY,response:captcha}), signal:AbortSignal.timeout(8000)
    });
    const check = await verified.json();
    if (!check.success || !['konnenelectrical.com','www.konnenelectrical.com'].includes(check.hostname)) return res.status(400).json({error:'Verification failed'});
    const endpoint = new URL('/api/konnen/website-intake',WORKFORGE_API_URL);
    if (endpoint.protocol !== 'https:') return res.status(503).json({error:'Online intake unavailable'});
    const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json','x-intake-secret':KONNEN_INTAKE_SECRET},body:JSON.stringify(request),redirect:'error',signal:AbortSignal.timeout(10000)});
    if (!response.ok) return res.status(response.status===400?400:503).json({error:'Request could not be saved'});
    const result = await response.json();
    if (!Number.isSafeInteger(result.id)) return res.status(503).json({error:'Request confirmation unavailable'});
    return res.status(201).json({id:result.id});
  } catch {
    return res.status(503).json({error:'Request could not be confirmed; contact the office before retrying'});
  }
};
