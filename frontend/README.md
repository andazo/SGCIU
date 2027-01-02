# SGCIU Frontend

Interfaz React y Vite para el registro ciudadano y el espacio administrativo de SGCIU.

## Desarrollo local

Desde esta carpeta, con Node.js 22:

```bash
npm ci
npm run dev
```

El backend debe estar disponible en `http://localhost:8000`. Para usar otra URL, configure
`VITE_API_BASE_URL` al iniciar Vite o construir la imagen. Es una configuración pública
del navegador; no coloque credenciales en variables `VITE_*`.

## Construcción

```bash
npm run build
npm run preview
```

## Flujos y comprobaciones

El portal ciudadano se implementa en `src/CitizenPortal.jsx`; las revisiones del personal,
en `src/ReviewWorkspace.jsx`. `src/api.js` concentra errores seguros y el transporte de
la capacidad ciudadana. Ejecute `npm test` para verificar estos límites y `npm run build`
para construir la interfaz. Las cuentas y los permisos siempre se validan en el backend.

Vite genera `dist/`. La imagen de producción sirve ese directorio mediante Nginx en
el puerto 8080. El `Dockerfile` recibe `VITE_API_BASE_URL` como argumento de construcción.

## Pruebas de adaptación a pantallas

Después de instalar las dependencias con `npm ci`, ejecute lo siguiente desde `frontend`.

```sh
npx playwright install chromium webkit
npm test
npm run test:responsive
```

Las pruebas de navegador usan una compilación local y respuestas simuladas. Comprueban
ambos portales de 320 a 1920 píxeles, el cambio de orientación durante la escritura,
el texto al 150 %, los mensajes largos, las ayudas y la preferencia de movimiento reducido.
Para guardar capturas, defina `SHOTS` con la ruta de una carpeta de salida.
La emulación de una ventana baja ayuda a evaluar el espacio de escritura. Conviene
comprobar también el teclado nativo en dispositivos físicos antes de producción.

## Organización

- `src/App.jsx`: carga independiente de cada portal según la ruta.
- `src/AdminApp.jsx`: acceso institucional, formularios internos y paneles administrativos.
- `src/CitizenPortal.jsx`: registro ciudadano guiado y formulario sin asistente.
- `src/ReviewWorkspace.jsx`: revisión humana con justificación de decisiones.
- `src/styles.css`: estilos institucionales, cargados solo en su ruta.
- `src/tokens.css`: tokens semánticos de la instalación municipal.
- `src/shared.css`: base de tipografía y controles de ambos portales.
- `src/citizen-base.css` y `src/citizen-enhancements.css`: estilos exclusivos del ciudadano.
- `src/Chat.jsx` comparte la caja de escritura y el historial entre los dos portales.
- `src/report.css` y `src/workspace.css` adaptan las vistas al espacio de cada panel.
- `src/main.jsx` ajusta la altura disponible cuando aparece el teclado en pantalla.
- `branding/`: recursos gráficos utilizados por la interfaz.
- `nginx.conf`: servicio de archivos y navegación de la aplicación en producción.

Los formularios se implementan en sus respectivos portales; los datos conversacionales y su
validación se gestionan en el backend. Consulte el README de la raíz para iniciar
la solución completa con Docker Compose.
