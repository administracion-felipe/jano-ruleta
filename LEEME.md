# Ruleta de premios JANO

App web para girar una ruleta de premios desde un iPad. Todo se edita desde la misma app (ícono ⚙️, PIN inicial **1234**).

## Subir (sin terminal)
1. En GitHub (cuenta administracion-felipe) crea el repo `jano-ruleta`.
2. "Add file → Upload files" y arrastra TODO el contenido de esta carpeta (no la carpeta misma).
3. En Netlify: "Add new site → Import from GitHub" → elige `jano-ruleta`. Netlify lee `netlify.toml` solo (build `npm run build`, publica `dist`).
4. Opcional: dominio `ruleta.janorepuestos.cl` → CNAME en Cloudflare en modo **DNS only (nube gris)**.

## Logo
El logo y el volante oficiales ya vienen incluidos en `src/assets/` (logo blanco para el fondo azul, logo azul para la tarjeta de premio, volante para el centro de la ruleta).

## En el iPad
Abre la URL en Safari → Compartir → "Agregar a pantalla de inicio". Así abre a pantalla completa, como app.
Recomendado: Ajustes → Accesibilidad → Acceso guiado, para que el cliente no salga de la app.

## Datos
Las ruletas, premios, stock e historial se guardan en el iPad (localStorage).
Usa Ajustes → "Descargar respaldo" para copiarlo a otro equipo.
