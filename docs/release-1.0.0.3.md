# Nodo 1.0.0.3

Segunda entrega del [feedback consolidado](feedback-backlog.md): trabajo diario, tareas y navegación. El paquete npm usa `1.0.0-3`.

## Inicio: qué atender

Inicio muestra contadores independientes de tareas, casos QA y bugs. Pulsar un contador abre sus pendientes; las listas permiten cambiar entre Hoy, Vencidas, Próximas, Por aclarar o responder, Retest disponible, Bloqueos, Todo pendiente y Todo el trabajo. Las listas son paginadas y abren directamente el detalle del registro. Recientes y favoritos de proyectos permanecen disponibles.

Las fechas se comparan como días de calendario enviados por el navegador. Próximas comprende los siete días siguientes, sin incluir hoy. Las tareas completadas no aparecen como vencidas ni pendientes. Una tarea sin fecha no se considera vencida. Los recordatorios anteriores siguen funcionando como vencimiento mientras no se indique una fecha propia; no se interpretan fechas escritas dentro de títulos.

Por aclarar o responder reúne tareas con `waitingFor`, casos en alcance por revisar y bugs por confirmar. Retest disponible reúne casos pendientes de retest y bugs listos para retest, contados como tipos distintos. Un bug corregido permanece pendiente hasta que se cierre o cancele. Estas vistas no envían correos ni notificaciones externas.

## Tareas y dependencias

Todas las tablas de tareas permiten guardar responsable, vencimiento, prioridad, dependencia, siguiente acción, motivo del bloqueo y persona de quien se espera una respuesta. El módulo corresponde a la página que contiene la tarea. Responsable y persona de respuesta son referencias de texto: no crean cuentas compartidas ni conceden acceso al proyecto.

El control para completar y el selector de estado modifican el mismo campo. La interfaz impide completar una tarea con dependencia pendiente, y la API vuelve a validarlo en la transacción de guardado. Se rechazan referencias nuevas a tareas ajenas o inexistentes, ciclos y autorreferencias. Si una dependencia se elimina o pasa a la papelera, debe recuperarse, sustituirse o quitarse el vínculo antes de completar la tarea. Reabrir una dependencia no reabre automáticamente tareas ya completadas.

Las copias de páginas y proyectos, y los bloques duplicados, reciben nuevos IDs de tareas y conservan sus relaciones internas. Una referencia fuera del bloque o página copiados se conserva cuando sigue perteneciendo al mismo proyecto. Las fechas y notas anteriores no se reescriben para poblar los nuevos campos.

## Módulos y páginas

La navegación se organiza en Módulos, Bugs, Reportes y Documentación. Cada sección permite buscar, ordenar y filtrar favoritos. Los favoritos se guardan en la base de datos y sobreviven a cambios de sesión o dispositivo.

La clasificación depende del contenido: páginas con casos o tablas son módulos; después tienen prioridad los reportes, los registros de bugs y, finalmente, las páginas de documentación. Añadir un bloque puede mover una página a otra sección sin cambiar sus datos. Los módulos muestran su avance propio; los bloqueos no ocultan el avance del resto. El resumen QA general está en Reportes. La sección Bugs ofrece una vista del proyecto y permite desplegar sus páginas de origen cuando existen.

Al crear una página puedes elegir módulo QA, módulo de desarrollo, documentación, resumen del proyecto o página vacía. Los módulos incluyen progreso de página, casos o trabajo de desarrollo, reporte de bugs, tareas y notas, todos editables. Los resúmenes usan alcance de proyecto. Las páginas existentes no reciben bloques nuevos automáticamente.

Los contadores de tareas y casos son independientes. El porcentaje general etiquetado Trabajo resuelto conserva el cálculo conjunto de unidades de trabajo; no es aprobación funcional. Las fórmulas QA de la entrega anterior permanecen disponibles en Reportes.

## Vistas de casos

Las vistas rápidas incluyen pendientes, retest, bloqueados, ajustes de script y dudas funcionales. Ajustes de script considera automatización en ajuste o que requiere ajuste; dudas funcionales considera casos en alcance con resultado por revisar. Los casos cancelados o fuera de alcance se excluyen de estas vistas de atención.

Una vista con nombre guarda la búsqueda, el resultado seleccionado y la vista rápida dentro del proyecto. Se permiten 20 por tabla y 200 por proyecto. Guardar o eliminar una vista no modifica los casos. Los enlaces directos a un caso abren su detalle aunque estuviera oculto por el filtro anterior. La conservación automática de todos los filtros y posiciones entre recargas sigue en el backlog; las vistas con nombre se recuperan explícitamente desde el selector.

## Persistencia y validación

SQLite pasa a esquema 5 y PostgreSQL a esquema 4. La migración solo añade `project_workspace`, con favoritos y vistas guardadas por proyecto. No transforma bloques ni modifica usuarios, proyectos, páginas, bugs, auditoría, sesiones o códigos de verificación. Se comprobó en una rama aislada de producción mediante huellas de las ocho tablas anteriores y una segunda ejecución idempotente.

`GET /api/work` entrega listas privadas por fecha, tipo, vista y página. `PATCH /api/projects/:id/workspace` actualiza un favorito o una vista a la vez, bajo el bloqueo del propietario, para conservar cambios concurrentes independientes. Todas las consultas verifican propiedad; la papelera queda fuera del trabajo diario. La importación de SQLite a PostgreSQL también conserva las preferencias.

Las versiones anteriores que rechazan PostgreSQL 4 necesitan una adaptación de compatibilidad antes de un rollback. Un rollback de la aplicación no revierte la base de datos. No borres las preferencias ni restaures datos anteriores sobre trabajo reciente.

La batería automatizada cubre privacidad, fechas, paginación, dependencias, duplicación, preferencias concurrentes, PostgreSQL e interacción de las nuevas vistas. También se revisaron en navegador Inicio, acceso directo a tareas, guardado de campos, favoritos y vistas guardadas con datos locales de prueba.
