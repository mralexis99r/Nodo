# Roadmap

La dirección del producto es mantener Nodo simple, funcional y minimalista. Este archivo separa lo implementado de las siguientes decisiones; no promete fechas ni servicios gratuitos de terceros.

## 0.1: base funcional

- [x] ReactJS, Node.js y TailwindCSS.
- [x] Cuentas privadas y sesiones.
- [x] Dashboard, proyectos y pestañas por feature.
- [x] Texto enriquecido, tablas de tareas y reportes.
- [x] Tarjetas locales para enlaces de trabajo.
- [x] Favoritos, búsqueda, paginación, duplicación y papelera.
- [x] Iconos editables, colores, perfil y temas claro y oscuro.
- [x] Interfaz en español e inglés con UTF-8.
- [x] Pruebas de aislamiento y CI.

## Siguiente iteración: decisiones con el arquitecto

- [ ] Revisar la experiencia visual y los flujos con uso diario real.
- [x] Confirmación doble del correo y verificación obligatoria por código de uso único.
- [x] Integrar Brevo y SMTP para enviar códigos reales.
- [ ] Recuperación de contraseña.
- [ ] Exportación y respaldo desde la interfaz.
- [ ] Importar notas y contenido desde Notion o Markdown.
- [ ] Tablas con columnas personalizadas y vistas de tablero.
- [ ] Reordenar páginas y bloques mediante arrastre.
- [ ] Búsqueda global en el contenido de las notas.
- [ ] Borradores recuperables y mejor recuperación de sesiones expiradas.

## Integraciones

- [ ] Elegir el primer proveedor: Jira o Azure DevOps.
- [ ] Definir OAuth o tokens individuales, permisos y cifrado de credenciales.
- [ ] Consultar metadatos reales de un WI: título, estado y responsable.
- [ ] Definir si la sincronización será de lectura o también de escritura.
- [ ] Integrar vistas de Figma con permisos explícitos.
- [ ] Agregar webhooks, manejo de límites de API y política de actualización.

## Escala y comunidad

- [x] Publicar en Render con PostgreSQL en Neon.
- [x] Incorporar migraciones versionadas de SQLite y PostgreSQL.
- [ ] Agregar observabilidad y pruebas de carga.
- [ ] Evaluar colaboración únicamente si mantiene clara la privacidad del espacio personal.

## Feedback y siguientes entregas

La versión 1.0.0.2 incorpora el primer bloque de consistencia: bugs canónicos, estados e identificadores separados, tres indicadores QA y auditoría de campos principales. El [backlog consolidado](feedback-backlog.md) conserva el alcance completo y distingue lo implementado de las siguientes entregas de trabajo diario, trazabilidad, análisis e integraciones. Consulta las [notas de versión](release-1.0.0.2.md) para las fórmulas y la migración.

La versión 1.0.0.3 incorpora Inicio con trabajo diario, tareas con dependencias, navegación por secciones, favoritos de páginas, plantillas QA y desarrollo, y vistas guardadas. La siguiente etapa será trazabilidad de ejecuciones y evidencias. Consulta sus [notas de versión](release-1.0.0.3.md).

La versión 1.0.0.4 añade la carga masiva de listas de casos sin pasos, desde una consulta puntual de Azure Test Plans, CSV/TSV o pegado, con deduplicación y conservación de estados. La conexión persistente con Microsoft Entra y la sincronización de resultados de Azure continúan pendientes. Consulta sus [notas de versión](release-1.0.0.4.md).

La versión 1.0.0.5 incorpora varios bugs por caso QA, detalle de cada vínculo y conteos por bug, con resultados de ejecución independientes. Consulta sus [notas de versión](release-1.0.0.5.md).

La versión 1.0.0.6 corrige notas con colores RGB, navegación después del guardado, controles del editor y organización en móvil. Añade acento de interfaz por cuenta con contraste ajustado. Consulta las [notas de versión](release-1.0.0.6.md).
