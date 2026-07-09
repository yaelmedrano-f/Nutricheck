/* ============================================================
   NutriCheck – Chatbot con IA (OpenRouter / DeepSeek vía proxy)
   ============================================================
   Este script llama a un backend propio (Cloudflare Worker) que
   guarda la API key de forma segura y reenvía la conversación a
   OpenRouter. La key NUNCA debe ponerse aquí ni en ningún archivo
   que se suba a GitHub Pages: este archivo es público.

   Para poner en marcha el proxy, revisa /server/README.md
   ============================================================ */

// 👉 Reemplaza esta URL por la de tu Cloudflare Worker una vez desplegado
// Ejemplo: "https://nutricheck-chat.tu-usuario.workers.dev"
const WORKER_URL = "https://rough-disk-0202.yael6330.workers.dev";

// Historial de la conversación (se envía al backend en cada mensaje
// para que la IA tenga contexto). Se reinicia al recargar la página.
let historial = [];

// Límite de mensajes que se guardan en memoria antes de recortar
const MAX_HISTORIAL = 20;

/* ------------------------------------------------------------
   Capa de seguridad local: si el mensaje contiene señales claras
   de riesgo (ideación suicida / autolesión), respondemos siempre
   con los recursos de ayuda de inmediato, sin esperar a la IA.
   Esto garantiza que ese mensaje nunca dependa de la disponibilidad
   ni del comportamiento del modelo.
   ------------------------------------------------------------ */
const SENALES_DE_RIESGO = [
  "quiero morir", "me quiero morir", "no quiero vivir", "quiero suicidarme",
  "voy a suicidarme", "quiero matarme", "me quiero matar", "quitarme la vida",
  "no quiero seguir viviendo", "ya no puedo mas", "ya no puedo más",
  "quiero hacerme daño", "quiero lastimarme", "me quiero hacer daño",
  "no vale la pena vivir", "mejor estaria muerto", "mejor estaría muerto"
];

const MENSAJE_CRISIS = `Lamento mucho que estés pasando por esto. Lo que sientes importa y no tienes que enfrentarlo solo/a.

Por favor, contacta ahora mismo a un profesional:
📞 Línea 113, opción 5 (MINSA) – orientación gratuita en salud mental, 24/7, desde cualquier operador.
🚨 Si tu vida corre peligro inmediato, llama al 106 (SAMU) o acude a la emergencia del hospital más cercano.
💬 También puedes escribir por WhatsApp al 955 557 000 o 952 842 623.

Si quieres, puedo quedarme aquí y seguir escuchándote mientras buscas ayuda.`;

function contieneSenalDeRiesgo(texto) {
  const normalizado = texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, ""); // quita tildes para comparar mejor

  return SENALES_DE_RIESGO.some((frase) => {
    const fraseNormalizada = frase
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return normalizado.includes(fraseNormalizada);
  });
}

/* ------------------------------------------------------------
   Utilidades de UI
   ------------------------------------------------------------ */
function crearMensajeUsuario(texto) {
  const div = document.createElement("div");
  div.classList.add("message", "user-message");

  const avatar = document.createElement("img");
  avatar.src = "assets/img/user-avatar.png";
  avatar.alt = "user";
  avatar.classList.add("avatar");

  const p = document.createElement("p");
  p.textContent = texto; // textContent evita inyección de HTML

  div.appendChild(p);
  div.appendChild(avatar);
  return div;
}

function crearMensajeBot({ cargando = false } = {}) {
  const div = document.createElement("div");
  div.classList.add("message", "bot-message");

  const avatar = document.createElement("img");
  avatar.src = "assets/img/bot-avatar.png";
  avatar.alt = "bot";
  avatar.classList.add("avatar");

  const p = document.createElement("p");
  if (cargando) {
    p.classList.add("loading");
    p.textContent = "Escribiendo...";
  }

  div.appendChild(avatar);
  div.appendChild(p);
  return div;
}

function agregarNotaSensible(chatboxBody) {
  const nota = document.createElement("p");
  nota.classList.add("nota-sensible");
  nota.textContent = "Este es un espacio de apoyo, no reemplaza la atención de un profesional de salud mental.";
  chatboxBody.appendChild(nota);
}

/* ------------------------------------------------------------
   Llamada al backend (Cloudflare Worker -> OpenRouter)
   ------------------------------------------------------------ */
async function pedirRespuestaIA(mensajesParaEnviar) {
  const response = await fetch(WORKER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: mensajesParaEnviar }),
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `Error del servidor (${response.status})`);
  }

  const data = await response.json();
  return data.reply;
}

/* ------------------------------------------------------------
   Envío de mensajes
   ------------------------------------------------------------ */
async function sendMessage() {
  const input = document.getElementById("chatInput");
  const chatboxBody = document.getElementById("chatboxBody");
  const boton = document.querySelector(".chat-input-area button");

  const userMessage = input.value.trim();
  if (!userMessage) return;

  chatboxBody.appendChild(crearMensajeUsuario(userMessage));
  input.value = "";
  input.disabled = true;
  if (boton) boton.disabled = true;
  chatboxBody.scrollTop = chatboxBody.scrollHeight;

  const loadingDiv = crearMensajeBot({ cargando: true });
  chatboxBody.appendChild(loadingDiv);
  chatboxBody.scrollTop = chatboxBody.scrollHeight;

  const parrafoRespuesta = loadingDiv.querySelector("p");

  // 1) Chequeo de seguridad local, antes de llamar a la IA
  if (contieneSenalDeRiesgo(userMessage)) {
    parrafoRespuesta.classList.remove("loading");
    parrafoRespuesta.textContent = MENSAJE_CRISIS;
    historial.push({ role: "user", content: userMessage });
    historial.push({ role: "assistant", content: MENSAJE_CRISIS });
    input.disabled = false;
    if (boton) boton.disabled = false;
    input.focus();
    chatboxBody.scrollTop = chatboxBody.scrollHeight;
    return;
  }

  // 2) Llamada normal a la IA
  historial.push({ role: "user", content: userMessage });
  if (historial.length > MAX_HISTORIAL) {
    historial = historial.slice(-MAX_HISTORIAL);
  }

  try {
    const respuesta = await pedirRespuestaIA(historial);
    parrafoRespuesta.classList.remove("loading");
    parrafoRespuesta.textContent = respuesta;
    historial.push({ role: "assistant", content: respuesta });
  } catch (err) {
    console.error("Error al contactar la IA:", err);
    parrafoRespuesta.classList.remove("loading");
    parrafoRespuesta.classList.add("error-message");
    parrafoRespuesta.textContent =
      "No pude conectarme con el asistente en este momento. Por favor, intenta de nuevo en unos segundos.";
    // no guardamos este intento fallido en el historial
    historial.pop();
  } finally {
    input.disabled = false;
    if (boton) boton.disabled = false;
    input.focus();
    chatboxBody.scrollTop = chatboxBody.scrollHeight;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("chatInput");
  input.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      event.preventDefault();
      sendMessage();
    }
  });
});
