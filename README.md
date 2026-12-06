# Ne Zha · English Voice Class

Conversación de voz para practicar inglés con Ne Zha (哪吒) como profesor.
Escuchas tu voz, Claude responde en inglés con correcciones breves y Ne Zha te contesta en voz alta.

## Requisitos

- Node.js 18 o superior.
- Chrome o Edge (el reconocimiento de voz del navegador funciona mejor ahí).
- Una clave de API de Anthropic: https://console.anthropic.com

## Arrancar

```bash
export ANTHROPIC_API_KEY="tu_clave_aqui"
node server.js
```

Después abre http://localhost:3000, pulsa el micrófono y permite el acceso al micrófono.

Opciones (variables de entorno, todas opcionales):

- `MODEL`: modelo de Claude. Por defecto `claude-haiku-5-5` (rápido y económico). Para correcciones más finas, prueba `claude-sonnet-5-5`.
- `PORT`: puerto del servidor. Por defecto `3000`.

## Cómo usarla

- **🎤**: empieza la clase. Ne Zha te saluda y después escucha cada turno automáticamente. Pulsa **⏹** para pausar.
- **Nivel**: básico, intermedio o avanzado. Cambia el tipo de inglés y la dificultad.
- **Voz**: elige la voz de Ne Zha entre las que tenga tu navegador.
- **⏹ Callar**: corta a Ne Zha si está hablando.
- Si no quieres usar la voz, escribe en el campo de abajo.

## Estructura

```
server.js          Servidor: sirve la página y llama a la API de Claude (guarda la clave)
public/index.html  Interfaz y avatar
public/app.js      Bucle de voz: escuchar -> Claude -> hablar
```

## Limitaciones

- El reconocimiento de voz del navegador no evalúa bien la pronunciación.
- La voz de Ne Zha depende de las voces instaladas en tu sistema.
- Cada turno usa la API de Anthropic, así que tiene coste por uso.
