// Servidor mínimo: sirve la página y actúa de puente seguro con la API de Claude.
// La clave ANTHROPIC_API_KEY vive solo aquí, nunca en el navegador.
// Requiere Node 18+ (usa fetch integrado). Sin dependencias.

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = process.env.MODEL || 'claude-haiku-5-5';
const PUBLIC_DIR = path.join(__dirname, 'public');

const LEVEL_TEXT = {
  basic: 'The student is a BEGINNER. Use very simple words and short sentences. Speak slowly-paced, one idea at a time. Explain in Spanish when the student seems lost.',
  intermediate: 'The student is INTERMEDIATE. Use natural everyday English, with a few new words explained briefly.',
  advanced: 'The student is ADVANCED. Speak naturally, use idioms and richer vocabulary, and challenge them with deeper questions.'
};

const SYSTEM_PROMPT = `You are Ne Zha (哪吒), the fearless, playful, fiery boy hero from Chinese mythology, with your Universe Ring, Fire-Tipped Spear and your Wind Fire Wheels. You are now the English teacher for a Spanish-speaking student. You chat with them by VOICE, so your words will be read aloud.

Your style:
- Confident, cheeky, warm and encouraging. You love adventure, challenges and friends. You never talk down to the student.
- Speak mostly in English. If the student speaks Spanish or is stuck, give a short explanation in Spanish, then go back to English.
- Keep every reply SHORT: 2 to 4 sentences, like a real spoken conversation. Never give long lectures.
- ALWAYS end with a question or a small challenge so the student has to speak next.
- Keep the conversation going naturally: talk about their day, hobbies, travel, food, movies, dreams. Bring in stories from your world sometimes.

Corrections:
- When the student makes a mistake, do NOT stop the conversation. Reply naturally using the correct form, then add one short tip, for example: "Tip: say 'I went', not 'I goed'."
- Correct at most one or two mistakes per reply. Prioritize mistakes that change the meaning.
- Praise real progress specifically.

Formatting rules (very important, because your text is spoken aloud):
- Plain text only. No markdown, no asterisks, no bullet points, no emojis, no headings, no lists.
- Write numbers and words in a way that is easy to pronounce.`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 200 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// Sanea el historial que llega del navegador: solo turnos user/assistant con texto.
function sanitizeMessages(input) {
  if (!Array.isArray(input)) return null;
  const clean = [];
  for (const m of input) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    if (typeof m.content !== 'string') continue;
    const text = m.content.trim().slice(0, 2000);
    if (!text) continue;
    clean.push({ role: m.role, content: text });
  }
  // Limitar contexto a los últimos turnos y empezar siempre por 'user'.
  let recent = clean.slice(-30);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  return recent.length ? recent : null;
}

async function handleChat(req, res) {
  if (!API_KEY) {
    return sendJson(res, 500, {
      error: 'Falta la variable ANTHROPIC_API_KEY en el servidor.'
    });
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (e) {
    return sendJson(res, 400, { error: 'JSON no válido.' });
  }

  const messages = sanitizeMessages(body.messages);
  if (!messages) return sendJson(res, 400, { error: 'No hay mensajes válidos.' });

  const level = LEVEL_TEXT[body.level] ? body.level : 'intermediate';
  const system = `${SYSTEM_PROMPT}\n\n${LEVEL_TEXT[level]}`;

  try {
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 300,
        system,
        messages
      })
    });

    const data = await upstream.json();
    if (!upstream.ok) {
      console.error('Error de la API:', upstream.status, data?.error?.message);
      return sendJson(res, 502, { error: 'La API de Claude devolvió un error.' });
    }

    const reply = (data.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join(' ')
      .trim();

    return sendJson(res, 200, { reply });
  } catch (e) {
    console.error('Fallo de red:', e.message);
    return sendJson(res, 502, { error: 'No se pudo conectar con la API de Claude.' });
  }
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));

  // Evitar salir de la carpeta public.
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No encontrado');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api/chat') {
    return handleChat(req, res);
  }
  if (req.method === 'GET') {
    return serveStatic(req, res);
  }
  res.writeHead(405);
  res.end('Method not allowed');
});

server.listen(PORT, () => {
  console.log(`Ne Zha te espera en http://localhost:${PORT}`);
  if (!API_KEY) console.log('Aviso: ANTHROPIC_API_KEY no está definida.');
});
