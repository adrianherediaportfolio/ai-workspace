# AI Workspace v0.0.8

Asistente de programación para Windows con sesiones locales, lectura de GitHub y modelos Qwen mediante Ollama. Automejora permite conversar y preparar cambios en el mismo chat. Para pedir una propuesta explícitamente, escribe **/automejora** seguido del cambio.

## Delegación cloud desde ChatGPT

La [guía de delegación cloud](docs/cloud-delegation.md) describe la cola de tareas con Nemotron 3 Ultra y OpenCode, la separación entre repositorios públicos y privados y la revisión obligatoria de PRs. Es independiente de la aplicación de escritorio.

## Migrar desde la versión portátil 2.x

Espera a que se guarden las respuestas pendientes. La aplicación anterior puede seguir abierta durante la copia. Los cambios posteriores no se sincronizan entre ambas carpetas. Desde una copia limpia del código ejecuta **node migrate.cjs** con Node.js 24 para Windows. Se crea AI-Workspace-Desktop junto a AI-Workspace-2-Portable, se copian las conversaciones y preferencias y se reutilizan las rutas de las herramientas instaladas. Conserva la instalación anterior porque contiene herramientas que se comparten. Las modificaciones de interfaz de la versión antigua permanecen en la copia original. Si falla la descarga, repite el comando. La copia de datos solo se realiza la primera vez.

La aplicación usa Electron y requiere conexión a GitHub al instalarse. Mantén activas las protecciones de Windows. Si el sistema bloquea un componente, detén la instalación y comprueba su procedencia y firma.

## Empezar

1. Instala Node.js 24, Git y Ollama para Windows. Comprueba que sus ejecutables están en PATH.
2. Con Ollama abierto, descarga los modelos desde PowerShell.

```powershell
ollama pull qwen3.5:9b-q4_K_M
ollama pull qwen3.5:4b-q4_K_M
```

3. Extrae el código en una carpeta propia y ejecuta **node desktop-install.cjs** desde ella. Requiere Node.js en Program Files. Descarga el motor Electron para Windows x64, verifica SHA-256 y crea el acceso directo **AI Workspace**. El chat abre una ventana independiente sin pestañas ni navegador externo. Para probar en navegador sigue disponible Abrir.cmd. La interfaz usa 127.0.0.1 con un puerto libre en escritorio y el puerto 11452 en modo navegador, y la instancia local de Ollama usa el puerto 11439.
4. Para salir pulsa **Cerrar servidor** o cierra la ventana de escritorio. En modo navegador, cerrar la pestaña deja el servidor activo.

## Actualización y contribuciones

- En la edición de escritorio, **Ajustes → Actualizar desde GitHub** compara los archivos con main de adrianherediaportfolio/ai-workspace. Revisa la lista y confirma la revisión de confianza. Se descargan los archivos de aplicación, se comprueban sus identificadores Git y se guarda una copia local antes de reiniciar. Este botón no actualiza Electron ni Ollama. Evita editar la instalación a mano. Los conflictos requieren revisión.
- Para contribuir, instala GitHub CLI y ejecuta **Conectar-GitHub.cmd**. Necesitas permiso de escritura. Después de probar una automejora, pulsa **Conservar versión** y abre **Ajustes → Crear PR de automejora**. Revisa los cambios acumulados y confirma. Se publican solo los archivos modificados entre index.html, style.css y ui.js. No incluyas información privada.
- La PR se crea como borrador en una rama nueva. Para incorporarla, revísala en GitHub, márcala como lista y fusiónala manualmente. El programa nunca la fusiona. Después vuelve a actualizar desde main.

## Uso

- Abre **⋯** junto a un chat para renombrarlo o cerrarlo. También puedes usar los controles de la cabecera. Recupera los chats cerrados en **Archivados**. Si falla un envío, **Volver a editar** recupera el mensaje sin reemplazar un borrador existente.

- **Enter** envía. **Mayús + Enter** crea otra línea. Puedes mantener cuatro tareas en curso, con una generación local cada vez para limitar el uso de memoria. Mantén la pestaña abierta mientras trabajas.
- El indicador estima los tokens de los mensajes visibles válidos a razón de tres caracteres por token. **S** empieza en cero, **M** en 2048, **L** en 4096 y **XL** en 8192. En XL conviene empezar otra conversación. La ventana efectiva de 8192 o 16384 incluye también instrucciones, fuentes y espacio para responder. Puede compactarse antes de XL.
- **GitHub** acepta un perfil o la URL de un repositorio. Selecciona un archivo o pide «Analiza a fondo el código y prioriza mejoras con pruebas». Se revisan fragmentos de hasta 18 archivos compatibles por grupos, con enlaces a la revisión consultada. El índice puede ser parcial. No se ejecuta el proyecto ni se verifica la disponibilidad de sus servicios. Para repositorios privados se requiere GitHub CLI autenticado y activar la opción correspondiente.
- **Internet** consulta fuentes públicas o una URL. Las búsquedas y rutas se envían a los servicios consultados. Evita información confidencial.
- **Automejora** permite pedir cambios en la interfaz HTML, CSS y JavaScript. Revisa el código antes de probarlo. Los controles automáticos no garantizan la seguridad del código generado. Confirma la prueba antes de 60 segundos o vuelve a la interfaz anterior. También puedes usar **Restaurar-interfaz.cmd**.

## Nemotron 3 Ultra

En Ajustes → NVIDIA NIM usa **Probar Ultra** para enviar un saludo exclusivamente a [Nemotron 3 Ultra](https://build.nvidia.com/nvidia/nemotron-3-ultra-550b-a55b). Se utiliza la misma clave local y se consume cuota del proveedor. El acceso depende de la cuenta.

Selecciona **Nemotron 3 Ultra** o escribe **Usa Nemotron Ultra**. El perfil intenta Ultra directamente incluso si el catálogo no se pudo consultar. Si falla, pasa a Ollama local y muestra el relevo en Actividad. Usa **/modelo** para comprobar la última respuesta. Con **Auto** o **NVIDIA NIM · Auto**, la consulta del catálogo da prioridad a Ultra si está listado. Se mantienen los permisos de envío a NVIDIA y la revisión de cambios de Automejora.

## Proveedores opcionales en la versión 0.0.8

La instalación funciona sin claves. Para configurar una cuenta, abre **Ajustes y actualizaciones → Modelos y proveedores**, pulsa **Obtener clave**, comprueba el plan gratuito y conecta la clave en su tarjeta. Usa **Probar** para verificar una respuesta real con un mensaje breve. Se consume cuota. Al cerrar el servidor se limpia la memoria de sesión. El archivo privado de NVIDIA permanece en tu equipo. No las pegues en el chat.

| Orden | Proveedor | Modelos permitidos |
| --- | --- | --- |
| 1 | [NVIDIA NIM](https://build.nvidia.com/settings/api-keys) | nvidia/nemotron-3-ultra-550b-a55b, nvidia/nemotron-3.5-super-vl-120b-a12b y Nemotron 3 Super si está disponible |
| 2 | [Google AI Studio](https://aistudio.google.com/apikey) | gemini-3.8-flash y gemini-3.1-flash-lite |
| 3 | [OpenRouter](https://openrouter.ai/keys) | z-ai/glm-5.3:free y openrouter/free |
| 4 | [Groq](https://console.groq.com/keys) | openai/gpt-oss-120b y openai/gpt-oss-20b |

Para NVIDIA, desconecta la cuenta anterior y revoca cualquier clave expuesta. En la edición de escritorio usa **Abrir archivo privado**. Se crea %USERPROFILE%\.config\nvidia\agent.env con permisos para tu usuario si aún no existe. Escribe la nueva clave entre las comillas de la única entrada NVIDIA_API_KEY. Guarda y cierra el editor. Confirma el plan gratuito y pulsa **Cargar clave local**. Con la casilla de carga automática, la edición de escritorio volverá a leer el archivo al arrancar. Se guarda únicamente esa preferencia en data. Desconectar la desactiva. Se envía un saludo de comprobación al conectar y al arrancar con la cuenta cargada. También puedes pulsar **Probar** para consultar el catálogo y verificar una respuesta real. Si no se puede consultar el catálogo se prueba el modelo principal directamente. Un error 410 retira el modelo de la rotación actual. Desconectar limpia la memoria, no revoca la clave.

Google usa la API nativa de Gemini. Si el primer modelo no está disponible, se intenta Flash-Lite en determinados fallos, como HTTP 404 o 503 sin espera obligatoria. El contador indica cuándo puedes repetir la prueba. Las claves de Google solo duran una sesión.

OpenRouter recibe un precio máximo de cero por solicitud y por tokens de entrada y salida. En los demás proveedores, el acceso gratuito depende de la cuenta y de la disponibilidad del modelo. **Utiliza solo cuentas o proyectos sin facturación habilitada**. La aplicación no puede verificar el plan mediante una clave ni impedir cargos si conectas una cuenta de pago. Si una respuesta informa de un coste positivo, se desconecta esa cuenta. Este control es posterior a la petición.

- Puedes usar el selector o escribir «cambia a NVIDIA», «usa Gemini», «usa Qwen 9B», «vuelve a Auto» o «/modelo». El enrutador cambia de perfil en el chat actual y la orden no se envía al proveedor.
- **Nube** pide permiso por chat, fuente y perfil. Si eliges Google, Groq u OpenRouter y falla el proveedor, se intenta con NVIDIA si está configurado y luego con Ollama. Si eliges NVIDIA, el respaldo es directamente local.
- **Recordar permiso de NVIDIA** requiere confirmación nativa una vez. Para Chat y Automejora en todos los chats con Auto, Potencia o NVIDIA, solo autoriza a NVIDIA y deja Ollama como respaldo. Desactívalo en Ajustes o desconecta NVIDIA. La carga de la clave al abrir es independiente.
- Cada turno en nube con GitHub, carpeta local, Internet o Automejora sin permiso recordado necesita además una confirmación de escritorio. Puede incluir código privado, comentarios, resultados de herramientas y propuestas. El historial que se comparte se limita a mensajes marcados en el mismo contexto. Separa los proyectos confidenciales y evita compartir secretos. Consultar GitHub o Internet implica conexiones externas aunque se use inferencia local.
- **Auto** usa el orden de la tabla para todas las consultas autorizadas, incluso las breves. Es una preferencia fija, no una medición de rendimiento. Potencia permite razonamiento local. Ahorro prioriza 4B en tareas breves.
- La cabecera muestra los modelos activos y fallos. Pulsa para ver el diagnóstico. Al abrir la edición de escritorio se prueba cada proveedor configurado y los modelos locales compatibles, y se consulta el catálogo público de Ollama. Las pruebas no incluyen tus documentos ni el historial y pueden consumir cuota y memoria.
- **Buscar versiones de Qwen** comprueba etiquetas de 4B, 9B y 27B de familias posteriores a 3.5. La detección depende del catálogo web de Ollama. Las descargas necesitan confirmación. Se mantienen los modelos anteriores. Los de 27B necesitan bastante RAM y pueden ser lentos en equipos con 8 GB de VRAM. Selecciona Qwen 9B si lo prefieres.
- Ante un fallo de proveedor o una cuota agotada se intenta otra opción y finalmente Ollama. En Ajustes puedes consultar actividad de sesión, tokens informados, peticiones, cuota comunicada y segundos hasta el siguiente intento. Las pausas son estimaciones cuando no existe Retry-After. Una tarea puede consumir varias peticiones. El nombre del modelo y los eventos se muestran en el chat.
- Puedes descargar Qwen 2.5 Coder 7B desde Ajustes. Se añade al selector cuando Ollama confirma la instalación. Es opcional y requiere conexión a Internet y varios GB de espacio.


## Privacidad y pruebas

Los chats y las preferencias se guardan en la carpeta data sin cifrado adicional. No compartas la URL de sesión, datos, claves, archivos .path ni copias de seguridad. Usa únicamente proyectos de confianza. Las cuotas dependen del proveedor.

Ejecuta **Pruebas.cmd** desde una copia limpia. Para incluir unittest, define PYTHON_EXE con la ruta completa a Python. Las pruebas de enrutamiento y de GitHub usan respuestas simuladas. Para comprobar el arranque silencioso de los turnos ejecuta también `node --permission --allow-fs-read=* quiet-check.mjs`.

