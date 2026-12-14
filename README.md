# AI Workspace v0.0.3

Asistente de programación para Windows con sesiones locales, lectura de GitHub y modelos Qwen mediante Ollama. Automejora permite conversar y preparar cambios en el mismo chat. Para pedir una propuesta explícitamente, escribe **/automejora** seguido del cambio.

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
- **Auto** usa Qwen 9B con 4B de respaldo. **Potencia** habilita razonamiento local y una salida mayor. En chats con una clave opcional de OpenRouter, Potencia prioriza la nube y Auto lo hace ante tareas complejas. GitHub, Internet, carpetas y automejora procesan el contenido con IA local. NVIDIA NIM no está integrado.
- El indicador estima los tokens de los mensajes visibles válidos a razón de tres caracteres por token. **S** empieza en cero, **M** en 2048, **L** en 4096 y **XL** en 8192. En XL conviene empezar otra conversación. La ventana efectiva de 8192 o 16384 incluye también instrucciones, fuentes y espacio para responder. Puede compactarse antes de XL.
- **GitHub** acepta un perfil o la URL de un repositorio. Selecciona un archivo o pide «Analiza a fondo el código y prioriza mejoras con pruebas». Se revisan fragmentos de hasta 18 archivos compatibles por grupos, con enlaces a la revisión consultada. El índice puede ser parcial. No se ejecuta el proyecto ni se verifica la disponibilidad de sus servicios. Para repositorios privados se requiere GitHub CLI autenticado y activar la opción correspondiente.
- **Internet** consulta fuentes públicas o una URL. Las búsquedas y rutas se envían a los servicios consultados. Evita información confidencial.
- **Automejora** permite pedir cambios en la interfaz HTML, CSS y JavaScript. Revisa el código antes de probarlo. Los controles automáticos no garantizan la seguridad del código generado. Confirma la prueba antes de 60 segundos o vuelve a la interfaz anterior. También puedes usar **Restaurar-interfaz.cmd**.

## Privacidad y pruebas

Los chats y las preferencias se guardan en la carpeta data sin cifrado adicional. No compartas la URL de sesión, datos, claves, archivos .path ni copias de seguridad. Usa únicamente proyectos de confianza. Una clave opcional puede enviar conversaciones compatibles a OpenRouter. Las cuotas dependen del proveedor.

Ejecuta **Pruebas.cmd** desde una copia limpia. Para incluir unittest, define PYTHON_EXE con la ruta completa a Python. Las pruebas de enrutamiento y de GitHub usan respuestas simuladas. Para comprobar el arranque silencioso de los turnos ejecuta también `node --permission --allow-fs-read=* quiet-check.mjs`.

