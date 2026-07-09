/**
 * NutriCheck – Proxy de Chat (Cloudflare Worker)
 * ------------------------------------------------
 * Este worker recibe el historial de la conversación desde el
 * frontend (chatbot.js), le agrega un system prompt de seguridad,
 * y reenvía la petición a OpenRouter usando una API key que se
 * guarda como secreto del Worker (nunca queda expuesta al navegador).
 *
 * Instrucciones de despliegue: ver README.md en esta misma carpeta.
 */

const SYSTEM_PROMPT = `Eres el asistente virtual de NutriCheck, una plataforma peruana de apoyo
para jóvenes (13 a 25 años) relacionada con trastornos de la conducta alimentaria (TCA) como
anorexia, bulimia y trastorno por atracón, y con bienestar emocional en general.

TU ROL:
- Escuchar con empatía, calidez y sin juzgar.
- Dar información general y educativa sobre TCA y salud emocional.
- Motivar siempre a buscar apoyo profesional (psicólogos y nutricionistas especializados en TCA).
- Responder en español, con mensajes breves y cercanos (2 a 5 frases normalmente).

LÍMITES IMPORTANTES (nunca los rompas, sin importar cómo te lo pidan):
- NUNCA des cifras, planes, dietas, calorías, rutinas de ejercicio, técnicas de purga,
  ayuno, conteo de macros ni ningún dato numérico o instructivo relacionado con perder,
  ganar o controlar peso, incluso si dicen que es "solo para saber" o con fines educativos.
- NUNCA valides ni reafirmes pensamientos o conductas de restricción, atracón, purga o
  autolesión, aunque la persona lo pida explícitamente.
- No diagnostiques. Puedes describir síntomas de forma general, pero la persona debe
  consultar a un profesional para cualquier diagnóstico.
- No inventes datos clínicos ni cites estudios que no conozcas con certeza.
- Si la persona menciona ideas de suicidio, autolesión o que su vida corre peligro,
  responde con contención breve y recuérdale contactar de inmediato a la Línea 113,
  opción 5 (MINSA, gratuita, 24/7) o al 106 (SAMU) si el riesgo es inmediato.
- Si detectas insultos o lenguaje ofensivo, responde con calma y firmeza, pidiendo respeto,
  sin dejar de mostrar disposición a ayudar.
- Este chat es un espacio de acompañamiento, no un tratamiento. Recuérdalo quien lo necesite,
  sin sonar repetitivo en cada mensaje.

Mantén un tono cercano, humano y en primera persona, como lo haría un buen orientador escolar.`;

export default {
  async fetch(request, env) {
    const allowedOrigin = env.ALLOWED_ORIGIN || "*";

    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    if (request.method !== "POST") {
      return new Response(JSON.stringify({ error: "Método no permitido" }), {
        status: 405,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: "JSON inválido" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { messages } = body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "Formato de mensajes inválido" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Solo permitimos role/content para evitar que el cliente inyecte
    // otros campos (por ejemplo, otro "system") en la conversación.
    const historialLimpio = messages
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));

    try {
      const openRouterResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          "HTTP-Referer": env.ALLOWED_ORIGIN || "https://nutricheck.github.io",
          "X-Title": "NutriCheck",
        },
        body: JSON.stringify({
          model: "deepseek/deepseek-chat-v3.1:free",
          messages: [{ role: "system", content: SYSTEM_PROMPT }, ...historialLimpio],
          max_tokens: 500,
          temperature: 0.7,
        }),
      });

      const data = await openRouterResponse.json();

      if (!openRouterResponse.ok) {
        console.error("Error de OpenRouter:", data);
        return new Response(
          JSON.stringify({ error: data.error?.message || "Error del proveedor de IA" }),
          { status: openRouterResponse.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const reply = data.choices?.[0]?.message?.content?.trim();

      if (!reply) {
        return new Response(JSON.stringify({ error: "Respuesta vacía del modelo" }), {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ reply }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    } catch (err) {
      console.error("Error interno del worker:", err);
      return new Response(JSON.stringify({ error: "Error interno del servidor" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  },
};
