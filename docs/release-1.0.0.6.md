# Nodo 1.0.0.6

## Guardado y navegación

El editor acepta colores literales de navegador en texto pegado: RGB/RGBA, HSL/HSLA y hexadecimal, además de los nombres básicos de color. Antes la API solo admitía hexadecimal de seis dígitos: una nota pegada con un color RGB fallaba al guardar y el bloqueo de navegación impedía cambiar a Bugs, Reportes u otra página.

La API sigue rechazando declaraciones CSS, URLs, variables CSS y enlaces ejecutables. El editor convierte enlaces pegados no admitidos en texto sin enlace y sincroniza una actualización limpia del servidor sin generar otra edición. Las acciones de formato conservan la selección. Los errores de guardado tienen un mensaje propio de página y ya no muestran instrucciones sobre contraseñas.

La protección de cambios pendientes permanece: si el servidor rechaza una escritura, el editor conserva el borrador y permite reintentar. Si hay una nota pendiente en una pestaña abierta, primero se debe pulsar **Reintentar guardado** y esperar la confirmación antes de recargar para aplicar la nueva interfaz.

## Espacio de trabajo

- Controles de bloque dentro del editor, sin superponerse a la navegación.
- Pestañas con espacio propio e importaciones agrupadas en un menú.
- Acciones principales de texto, tareas y casos visibles; bloques adicionales en **Otros bloques**.
- Vistas de casos disponibles sin mostrar permanentemente el formulario para guardar una vista.
- Navegación de módulos más compacta, plegable en pantallas pequeñas.
- Mejor distribución de progreso, barras de formato y tablas vacías; las tablas anchas conservan desplazamiento interno.
- Barra lateral cerrada sin ocupar visualmente la pantalla ni recibir foco en móvil.

## Apariencia por cuenta

**Preferencias → Color de la interfaz** ofrece seis acentos y un selector personalizado. La elección se guarda en la cuenta y se recupera al iniciar sesión. El color se aplica a botones, enlaces y foco; los colores semánticos de los estados QA permanecen independientes. El acento se ajusta para mantener contraste mínimo de 4.5:1 con el fondo de referencia y el texto del botón en claro y oscuro.

## Datos y validación

Se añade únicamente `users.accent`, con valor inicial azul. SQLite pasa de esquema 5 a 6 y PostgreSQL de 4 a 5. Los clientes anteriores que omiten el campo no sustituyen un acento ya elegido. La importación SQLite conserva el acento cuando existe y usa el valor inicial en archivos antiguos.

La migración se verificó en una rama de Neon: los hashes de páginas, bugs, usuarios sin el nuevo campo y sesiones permanecieron iguales. El contenido y las relaciones de los casos no se transforman. La aplicación 1.0.0.5 no inicia sobre PostgreSQL de esquema 5 por su comprobación de versión; cualquier reversión debe usar código compatible con el nuevo esquema, sin eliminar la columna ni restaurar datos a ciegas.

Se validan guardado y recarga de colores pegados con Tiptap, formato, conservación de borradores al fallar y reintentar, navegación entre secciones, privacidad de preferencias y persistencia en PostgreSQL. La revisión del navegador cubrió anchos de 320, 390, 768, 1024 y 1440 píxeles, en modos claro y oscuro.
