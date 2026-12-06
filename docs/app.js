// Ne Zha · English Voice Class (versión web estática para móvil).
// La página llama directamente a la API de Claude desde el navegador.
// La clave se guarda solo en el localStorage de este dispositivo, nunca en el código.
// Flujo: escuchar (Web Speech API) -> Claude -> hablar (speechSynthesis) -> volver a escuchar.

const MODEL = 'claude-haiku-5-5';
const KEY_STORAGE = 'nezha_api_key';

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

const $ = (id) => document.getElementById(id);
const els = {
  mic: $('mic'),
  status: $('status'),
  avatar: $('avatar'),
  chat: $('chat'),
  level: $('level'),
  voice: $('voice'),
  stopSpeech: $('stopSpeech'),
  form: $('typing'),
  input: $('textInput'),
  keyForm: $('keyForm'),
  keyInput: $('keyInput'),
  keyState: $('keyState'),
  keyChange: $('keyChange')
};

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const canSpeak = 'speechSynthesis' in window;

const state = {
  messages: [],
  conversation: false,
  busy: false,
  recognition: null,
  started: false
};

// ---------- Clave de API ----------
function refreshKeyUI() {
  const has = !!localStorage.getItem(KEY_STORAGE);
  els.keyForm.hidden = has;
  els.keyState.hidden = !has;
}

els.keyForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const key = els.keyInput.value.trim();
  if (!key.startsWith('sk-')) {
    setStatus('Esa clave no parece válida. Debe empezar por sk-');
    return;
  }
  localStorage.setItem(KEY_STORAGE, key);
  els.keyInput.value = '';
  refreshKeyUI();
  setStatus('Clave guardada en este dispositivo. Pulsa el micrófono para empezar.');
});

els.keyChange.addEventListener('click', () => {
  localStorage.removeItem(KEY_STORAGE);
  refreshKeyUI();
});

// ---------- UI ----------
function setStatus(text) { els.status.textContent = text; }

function addBubble(kind, text, label) {
  const div = document.createElement('div');
  div.className = `msg ${kind}`;
  if (label) {
    const l = document.createElement('span');
    l.className = 'label';
    l.textContent = label;
    div.appendChild(l);
  }
  div.appendChild(document.createTextNode(text));
  els.chat.appendChild(div);
  els.chat.scrollTop = els.chat.scrollHeight;
}

function setMicUI() {
  els.mic.classList.toggle('on', state.conversation);
  els.mic.textContent = state.conversation ? '⏹' : '🎤';
}

function setAvatar({ speaking = false, listening = false }) {
  els.avatar.classList.toggle('speaking', speaking);
  els.avatar.classList.toggle('listening', listening);
}

function cleanForSpeech(text) {
  return text.replace(/[*_#`>~|]/g, '').replace(/\s+/g, ' ').trim();
}

// ---------- Voces ----------
function loadVoices() {
  if (!canSpeak) return;
  const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  const score = (v) => {
    const n = v.name.toLowerCase();
    let s = 0;
    if (v.lang.toLowerCase().startsWith('en-us')) s += 2;
    if (/male|david|mark|guy|daniel|george|google/.test(n)) s += 3;
    return s;
  };
  all.sort((a, b) => score(b) - score(a));
  els.voice.innerHTML = '';
  all.forEach((v, i) => {
    const opt = document.createElement('option');
    opt.value = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    if (i === 0) opt.selected = true;
    els.voice.appendChild(opt);
  });
  if (!all.length) {
    const opt = document.createElement('option');
    opt.textContent = 'Voz por defecto';
    els.voice.appendChild(opt);
  }
}

function selectedVoice() {
  if (!canSpeak) return null;
  return speechSynthesis.getVoices().find((v) => v.name === els.voice.value) || null;
}

// ---------- Hablar ----------
function speak(text) {
  return new Promise((resolve) => {
    if (!canSpeak) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    const voice = selectedVoice();
    if (voice) u.voice = voice;
    u.rate = 1.0;
    u.pitch = 1.1;
    setAvatar({ speaking: true });
    setStatus('Ne Zha está hablando…');
    const done = () => {
      setAvatar({});
      resolve();
    };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  });
}

// ---------- Escuchar ----------
function startListening() {
  if (!SpeechRec || !state.conversation || state.busy) return;
  const rec = new SpeechRec();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  rec.onstart = () => {
    setAvatar({ listening: true });
    setStatus('Te escucho… habla en inglés');
  };

  rec.onresult = (e) => {
    let interim = '';
    let final = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) final += r[0].transcript;
      else interim += r[0].transcript;
    }
    if (interim) setStatus(`… ${interim}`);
    if (final.trim()) {
      state.busy = true;
      askTeacher(final.trim());
    }
  };

  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      state.conversation = false;
      setMicUI();
      setStatus('Permiso de micrófono denegado. Permítelo en el navegador o escribe abajo.');
    } else if (e.error === 'network') {
      state.conversation = false;
      setMicUI();
      setStatus('El reconocimiento de voz necesita conexión. Prueba de nuevo o escribe abajo.');
    }
  };

  rec.onend = () => {
    setAvatar({});
    state.recognition = null;
    if (state.conversation && !state.busy) setTimeout(startListening, 250);
  };

  state.recognition = rec;
  try {
    rec.start();
  } catch (err) {
    state.recognition = null;
  }
}

function stopListening() {
  if (state.recognition) {
    state.recognition.onend = null;
    state.recognition.abort();
    state.recognition = null;
  }
}

// ---------- Llamada directa a Claude ----------
function recentMessages() {
  let recent = state.messages.slice(-30);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  return recent;
}

async function callClaude(level) {
  const key = localStorage.getItem(KEY_STORAGE);
  if (!key) throw new Error('Falta tu clave de API. Pégala arriba y pulsa Guardar.');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 300,
      system: `${SYSTEM_PROMPT}\n\n${LEVEL_TEXT[level] || LEVEL_TEXT.intermediate}`,
      messages: recentMessages()
    })
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'La API de Claude devolvió un error.');
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(' ');
}

// ---------- Conversación ----------
async function askTeacher(userContent, { showStudent = true } = {}) {
  state.busy = true;
  stopListening();
  if (showStudent) addBubble('student', userContent, 'Tú');
  state.messages.push({ role: 'user', content: userContent });
  setStatus('Ne Zha está pensando…');
  setAvatar({});

  try {
    const reply = cleanForSpeech(await callClaude(els.level.value));
    state.messages.push({ role: 'assistant', content: reply });
    addBubble('teacher', reply, 'Ne Zha');
    state.busy = false;
    await speak(reply);
  } catch (err) {
    state.messages.pop();
    addBubble('system', `Ups: ${err.message}`);
    setStatus('Algo salió mal. Pulsa el micrófono para intentarlo de nuevo.');
    state.conversation = false;
    setMicUI();
  } finally {
    state.busy = false;
    if (state.conversation) startListening();
  }
}

function greet() {
  askTeacher('Hi Ne Zha! Let us start our English class.', { showStudent: false });
}

function toggleConversation() {
  if (state.conversation) {
    state.conversation = false;
    stopListening();
    if (canSpeak) speechSynthesis.cancel();
    setAvatar({});
    setMicUI();
    setStatus('Conversación en pausa. Pulsa el micrófono para seguir.');
    return;
  }

  if (!localStorage.getItem(KEY_STORAGE)) {
    setStatus('Primero pega tu clave de API arriba y pulsa Guardar.');
    return;
  }
  if (!SpeechRec) {
    setStatus('Tu navegador no tiene reconocimiento de voz. Usa Chrome, o escribe abajo.');
    return;
  }

  state.conversation = true;
  setMicUI();

  if (!state.started) {
    state.started = true;
    greet();
  } else if (!state.busy) {
    startListening();
  }
}

// ---------- Eventos ----------
els.mic.addEventListener('click', toggleConversation);

els.stopSpeech.addEventListener('click', () => {
  if (canSpeak) speechSynthesis.cancel();
});

els.form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = els.input.value.trim();
  if (!text || state.busy) return;
  if (!localStorage.getItem(KEY_STORAGE)) {
    setStatus('Primero pega tu clave de API arriba y pulsa Guardar.');
    return;
  }
  els.input.value = '';
  state.started = true;
  askTeacher(text);
});

if (canSpeak) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
} else {
  els.voice.innerHTML = '<option>No disponible</option>';
}

refreshKeyUI();
if (!SpeechRec) {
  setStatus('Tu navegador no tiene reconocimiento de voz. Usa Chrome, o escribe abajo.');
} else if (!localStorage.getItem(KEY_STORAGE)) {
  setStatus('Pega tu clave de API arriba y pulsa Guardar para empezar.');
}
