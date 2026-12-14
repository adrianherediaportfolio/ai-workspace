# AI Workspace v0.0.1

Asistente de programación para Windows con sesiones locales, lectura de GitHub y modelos Qwen mediante Ollama. Esta es la primera versión pública. Sustituye la numeración de los prototipos portátiles 2.x.

## Empezar

1. Instala Node.js 24, Git y Ollama para Windows. Comprueba que sus ejecutables están en PATH.
2. Con Ollama abierto, descarga los modelos desde PowerShell.

```powershell
ollama pull qwen3.5:9b-q4_K_M
ollama pull qwen3.5:4b-q4_K_M
```

3. Descarga el código, extrae el ZIP en una carpeta de usuario y ejecuta **Abrir.cmd**. Con Node en su ruta estándar puedes usar **Abrir-sin-consola.vbs**. La aplicación inicia una instancia local de Ollama en el puerto 11439 y abre la interfaz en 127.0.0.1, puerto 11452.
4. Para salir pulsa **Cerrar servidor**. Cerrar la pestaña deja el servidor activo. Si actualizas, guarda antes tus borradores y termina las tareas. El botón de componentes actualiza herramientas auxiliares, no el código de la aplicación.

## Uso

- **Enter** envía. **Mayús + Enter** crea otra línea. Puedes mantener cuatro tareas en curso, con una generación local cada vez para limitar el uso de memoria. Mantén la pestaña abierta mientras trabajas.
- **Auto** usa Qwen 9B con 4B de respaldo. **Potencia** habilita razonamiento local y una salida mayor. En chats con una clave opcional de OpenRouter, Potencia prioriza la nube y Auto lo hace ante tareas complejas. GitHub, Internet, carpetas y automejora procesan el contenido con IA local. NVIDIA NIM no está integrado.
- El indicador estima los tokens de los mensajes visibles válidos a razón de tres caracteres por token. **S** empieza en cero, **M** en 2048, **L** en 4096 y **XL** en 8192. En XL conviene empezar otra conversación. La ventana efectiva de 8192 o 16384 incluye también instrucciones, fuentes y espacio para responder. Puede compactarse antes de XL.
- **GitHub** acepta un perfil o la URL de un repositorio. Selecciona un archivo o pide «Analiza a fondo el código y prioriza mejoras con pruebas». Se revisan fragmentos de hasta 18 archivos compatibles por grupos, con enlaces a la revisión consultada. El índice puede ser parcial. No se ejecuta el proyecto ni se verifica la disponibilidad de sus servicios. Para repositorios privados se requiere GitHub CLI autenticado y activar la opción correspondiente.
- **Internet** consulta fuentes públicas o una URL. Las búsquedas y rutas se envían a los servicios consultados. Evita información confidencial.
- **Automejora** permite pedir cambios en la interfaz HTML, CSS y JavaScript. Revisa el código antes de probarlo. Los controles automáticos no garantizan la seguridad del código generado. Confirma la prueba antes de 60 segundos o vuelve a la interfaz anterior. También puedes usar **Restaurar-interfaz.cmd**.

## Privacidad y pruebas

Los chats y las preferencias se guardan en la carpeta data sin cifrado adicional. No compartas la URL de sesión, datos, claves, archivos .path ni copias de seguridad. Usa únicamente proyectos de confianza. Una clave opcional puede enviar conversaciones compatibles a OpenRouter. Las cuotas dependen del proveedor.

Ejecuta **Pruebas.cmd** desde una copia limpia. Para incluir unittest, define PYTHON_EXE con la ruta completa a Python. Las pruebas de enrutamiento y de GitHub usan respuestas simuladas. Para comprobar el arranque silencioso de los turnos ejecuta también `node --permission --allow-fs-read=* quiet-check.mjs`.

