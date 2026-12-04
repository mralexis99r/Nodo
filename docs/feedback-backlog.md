# Feedback consolidado

Objetivo: mostrar qué atender, conservar la trazabilidad y reducir la captura duplicada, manteniendo una interfaz sencilla para QA y desarrollo. Las propuestas recibidas son oportunidades de mejora; no se consideran automáticamente defectos confirmados.

## Primera entrega: consistencia, versión 1.0.0.2

- [x] Guardar cada bug una sola vez por proyecto; los casos y bloques conservan referencias al registro.
- [x] Vincular varios bugs por caso QA, mostrar todos sus IDs, quitar vínculos individuales y contar el caso en cada bug sin cambiar el resultado QA (1.0.0.5).
- [x] Separar resultado del caso, situación administrativa, estado del bug y automatización.
- [x] Separar ID del caso, ID y enlace de HU, e ID y enlace del bug. Mostrar referencia corta y nombre legible, conservando la referencia completa en el detalle.
- [x] No convertir un ajuste de script en aprobación ni crear un bug funcional por el solo hecho de una ejecución fallada.
- [x] Estados propios de bugs: activo, por confirmar, listo para retest, corregido, cerrado y cancelado. Filtro inicial que oculta cerrados y cancelados.
- [x] Mostrar casos afectados, módulos, última actualización y siguiente acción en el reporte de bugs.
- [x] Mantener los resultados de los casos al cambiar un bug; sugerir revisar el bug al aprobar un caso, sin cerrarlo automáticamente.
- [x] Compartir la última nota del caso con el bug mediante una acción explícita que agrega contenido sin sustituir las notas anteriores.
- [x] Corregir ID y enlace desde el detalle, impedir identidades externas duplicadas y rechazar discrepancias entre ID y enlace de Azure.
- [x] Advertir al corregir o cerrar un bug con casos pendientes; señalar fuentes antiguas con estados o notas contradictorias.
- [x] Separar ejecución, aprobación funcional y trabajo resuelto, con alcance, fórmula, cantidades y lista de casos al pulsar cada indicador.
- [x] Priorizar bloqueos, retests, resultados por aclarar, fallos y pendientes en el resumen QA; comparar módulos y ofrecer acceso al trabajo correspondiente.
- [x] Registrar autor, fecha, valor anterior y nuevo en cambios de campos principales de casos y bugs. Mostrar los últimos 50 eventos del registro seleccionado.
- [x] Conservar filtros y búsqueda del reporte de bugs después de guardar un bug, sin desmontar el editor.
- [x] Migrar conservando una copia íntegra de los bloques anteriores y probar idempotencia en una rama aislada de producción.

Las fórmulas, compatibilidad y límites de esta entrega están en [las notas de versión](release-1.0.0.2.md). Los datos de ejecuciones, evidencias y tendencias todavía no están implementados.

## Segunda entrega: trabajo diario, versión 1.0.0.3

- [x] Inicio con Hoy, vencidas, próximas, respuestas pendientes y retests disponibles; mantener recientes y favoritos.
- [x] Contadores separados de tareas, casos y bugs, con acceso a listas filtradas y al detalle exacto.
- [x] Navegación del proyecto por módulos, bugs, reportes y documentación, con búsqueda, orden y favoritos de páginas.
- [x] Plantillas de módulo QA y desarrollo con avance propio, trabajo, bugs, tareas y documentación.
- [x] Mostrar módulos afectados por bloqueos sin ocultar el avance de los demás módulos.
- [x] Vistas rápidas y guardadas para pendientes, retests, bloqueos, ajustes de script y dudas funcionales.
- [x] Tareas con responsable, vencimiento propio, módulo, dependencia, siguiente acción y motivo del bloqueo. Completar de forma consistente con su estado y validar dependencias.
- [x] Separar contadores de tareas operativas y casos QA en Inicio y proyecto; identificar el avance conjunto como Trabajo resuelto y mantener la aprobación QA por separado.

Consulta los alcances y límites en [las notas de versión](release-1.0.0.3.md). Las respuestas formales, ejecuciones y evidencias siguen en la siguiente etapa.

## Después: trazabilidad

La entrega adicional [1.0.0.4](release-1.0.0.4.md) permite cargar listas de casos sin pasos desde Azure Test Plans, CSV o pegado. Su consulta puntual es de lectura y conserva los estados de Nodo. La conexión persistente y las ejecuciones de Azure siguen pendientes.

- [ ] Ejecuciones inmutables con fecha, release, ambiente, rol, resultado y evidencia. El registro de cambios actual no sustituye este historial de ejecuciones.
- [ ] Clasificar causa de fallo: funcional, script, datos o ambiente; distinguir automatización ajustada de ejecutada y validada.
- [ ] Relacionar retests con bugs y distinguir reapariciones de problemas nuevos.
- [ ] Detalle de caso por secciones: resumen, pasos, ejecuciones, evidencias e histórico.
- [ ] Capturas, PDF y videos con vista previa y contexto del ambiente.
- [ ] Relación con HU y criterio de aceptación; respuestas de PO, BA y desarrollo, incluidos cambios de alcance y cancelaciones.
- [ ] Ampliar auditoría a pasos, evidencias, tareas, eliminaciones y cambios de alcance; navegación del histórico completo.
- [ ] Resolver contradicciones mediante un flujo de revisión, más allá de las advertencias y validaciones actuales.

## Después: análisis, integración y acabado

- [ ] Reportes por proyecto, módulo, release, periodo, rol y tipo de ejecución.
- [ ] Tendencias de aprobación, bugs abiertos y cerrados, retests y antigüedad de bloqueos; comparar periodos con fecha de corte.
- [ ] Exportación con filtros y definición de indicadores; distinguir bugs únicos de casos afectados.
- [ ] Azure DevOps inicialmente de consulta, con última sincronización y discrepancias visibles; conservar estados independientes de Nodo.
- [ ] Búsqueda global por caso, bug, HU y nota.
- [ ] Extender importación con validación por fila, revisión de duplicados y formatos adicionales; ya existe vista previa de matrices de prueba.
- [ ] Deshacer, respaldo completo y restauración verificable; ya existe papelera recuperable y recuperación del guardado mientras la ventana permanece abierta.
- [ ] Revisar contraste, densidad, encabezados fijos, columnas ajustables y navegación por teclado.
- [ ] Preservar posición, filtros y paginación en todos los flujos, incluidos recarga y cambios de página; la conservación actual del reporte de bugs aplica al guardado dentro de la misma vista.

Cada entrega debe mantener aislamiento entre cuentas, español e inglés, y los datos originales de importación. No se enviarán evidencias ni notas a proveedores externos como consecuencia de pegar un enlace de trabajo.
