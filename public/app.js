// Conversación de voz con Ne Zha.
// Flujo: escuchar (Web Speech API) -> /api/chat -> hablar (speechSynthesis) -> volver a escuchar.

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
  send: $('sendBtn')
};

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
const canSpeak = 'speechSynthesis' in window;

const state = {
  messages: [],          // historial { role, content } que se envía al servidor
  conversation: false,   // ¿modo voz activo?
  busy: false,           // ¿esperando respuesta o hablando?
  recognition: null,
  started: false
};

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

// Quita símbolos de formato para que la voz no los lea.
function cleanForSpeech(text) {
  return text.replace(/[*_#`>~|]/g, '').replace(/\s+/g, ' ').trim();
}

// ---------- Voces ----------
function loadVoices() {
  if (!canSpeak) return;
  const all = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
  // Prioriza voces masculinas o jóvenes si el navegador las expone.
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
    u.pitch = 1.1; // un poco más juvenil para Ne Zha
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
      handleStudentText(final.trim());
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
    // 'no-speech' y 'aborted' se ignoran: onend reinicia la escucha si toca.
  };

  rec.onend = () => {
    setAvatar({});
    state.recognition = null;
    if (state.conversation && !state.busy) {
      setTimeout(startListening, 250);
    }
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

// ---------- Conversación ----------
async function askTeacher(userContent, { showStudent = true } = {}) {
  state.busy = true;
  stopListening();
  if (showStudent) addBubble('student', userContent, 'Tú');
  state.messages.push({ role: 'user', content: userContent });
  setStatus('Ne Zha está pensando…');
  setAvatar({});

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: state.messages, level: els.level.value })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error desconocido');

    const reply = cleanForSpeech(data.reply || '');
    state.messages.push({ role: 'assistant', content: reply });
    addBubble('teacher', reply, 'Ne Zha');
    state.busy = false;
    await speak(reply);
  } catch (err) {
    // Si falló la petición, retiramos el último turno del usuario para no romper el historial.
    state.messages.pop();
    addBubble('system', `Ups: ${err.message}`);
    setStatus('Algo salió mal. Pulsa el micrófono para intentarlo de nuevo.');
    state.conversation = false;
    setMicUI();
  } finally {
    state.busy = false;
    if (state.conversation) startListening();
    else if (!els.status.textContent.startsWith('Ups')) setStatus('Pulsa el micrófono para seguir');
  }
}

function handleStudentText(text) {
  askTeacher(text);
}

// Primera vez: Ne Zha saluda y pregunta el nombre (el aviso al servidor no se muestra).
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

  if (!SpeechRec) {
    setStatus('Tu navegador no tiene reconocimiento de voz. Usa Chrome o Edge, o escribe abajo.');
    return;
  }

  state.conversation = true;
  setMicUI();

  // Primera interacción: saludo de Ne Zha; después, seguir escuchando.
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
  els.input.value = '';
  if (!state.started) state.started = true;
  askTeacher(text);
});

if (canSpeak) {
  loadVoices();
  speechSynthesis.onvoiceschanged = loadVoices;
} else {
  els.voice.innerHTML = '<option>No disponible</option>';
}

if (!SpeechRec) {
  setStatus('Tu navegador no tiene reconocimiento de voz. Usa Chrome o Edge, o escribe abajo.');
}
