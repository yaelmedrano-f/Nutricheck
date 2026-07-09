# Backend del chatbot de NutriCheck

GitHub Pages solo sirve archivos estáticos (HTML/CSS/JS): no puede
guardar contraseñas ni API keys en secreto. Por eso, para conectar el
chat a una IA real sin exponer la key de la API en el navegador, se usa
un **Cloudflare Worker** gratuito como intermediario:

```
Navegador (chatbot.js)  →  Cloudflare Worker (guarda la key)  →  OpenRouter (IA)
```

El Worker es el único lugar donde vive la API key. El código del sitio
web (público en GitHub) nunca la contiene.

## 1. Crea una cuenta y una API key en OpenRouter

1. Entra a https://openrouter.ai y crea una cuenta gratis.
2. Ve a **Keys** → **Create Key** y copia la key generada.
3. El modelo usado por defecto es `deepseek/deepseek-chat-v3.1:free`
   (gratuito). Puedes revisar otros modelos gratuitos en
   https://openrouter.ai/models?max_price=0 y cambiar el nombre del
   modelo en `worker.js` si quieres probar otro.

## 2. Despliega el Worker (gratis, sin tarjeta)

Necesitas Node.js instalado. Luego, desde esta carpeta (`server/`):

```bash
npm install -g wrangler
wrangler login          # abre el navegador para vincular tu cuenta Cloudflare (gratis)
wrangler secret put OPENROUTER_API_KEY   # pega aquí la key de OpenRouter cuando te la pida
wrangler deploy
```

Al terminar, `wrangler` te dará una URL parecida a:

```
https://nutricheck-chat.tu-subdominio.workers.dev
```

Esa es la URL de tu backend.

## 3. Conecta el frontend con el Worker

Abre `public/assets/scripts/chatbot.js` y reemplaza:

```js
const WORKER_URL = "https://nutricheck-chat.TU-SUBDOMINIO.workers.dev";
```

con la URL real que te dio `wrangler deploy`.

## 4. (Recomendado) Restringe quién puede usar tu Worker

Por defecto `wrangler.toml` permite llamadas desde cualquier origen
(`ALLOWED_ORIGIN = "*"`). Una vez que sepas la URL final de tu GitHub
Pages (por ejemplo `https://tuusuario.github.io`), cámbiala en
`wrangler.toml` y vuelve a correr `wrangler deploy`. Esto evita que
otras webs usen tu API key gratuita "gratis" a tu costa.

## 5. Prueba

Abre `public/chatbot.html` en tu navegador (o publica el sitio en
GitHub Pages) y escribe un mensaje. Si algo falla, revisa la consola
del navegador (F12) y los logs del Worker con:

```bash
wrangler tail
```

## Notas de seguridad y buenas prácticas ya incluidas

- La key de OpenRouter **nunca** se envía al navegador: solo vive como
  secreto del Worker.
- El Worker define el "system prompt" (instrucciones de comportamiento
  de la IA), no el navegador, para que no pueda manipularse desde el
  cliente.
- El frontend (`chatbot.js`) detecta localmente frases de riesgo
  (ideación suicida / autolesión) y responde de inmediato con líneas
  de ayuda (Línea 113 opción 5 – MINSA, SAMU 106), sin depender de que
  el modelo de IA responda correctamente en ese momento.
- El historial enviado a la IA se limita a los últimos 20 mensajes y
  2000 caracteres por mensaje, para evitar abusos y controlar costos.

## Límites del plan gratuito

- **Cloudflare Workers (free)**: 100,000 peticiones/día — de sobra para
  un proyecto académico.
- **OpenRouter (modelos `:free`)**: sujeto a límites de uso por minuto
  y por día que OpenRouter puede ajustar; si el chat empieza a fallar
  por límite de cuota, puedes esperar unos minutos o cambiar a otro
  modelo gratuito en `worker.js`.
