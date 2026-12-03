# Nodo 1.0.0.2

Primera entrega del [feedback consolidado](feedback-backlog.md): consistencia de casos, bugs e indicadores. El paquete npm usa `1.0.0-2`.

## Casos y bugs independientes

Cada caso guarda resultado (`not_run`, `running`, `passed`, `failed`, `blocked`, `retest`, `review`) y situación (`active`, `closed`, `cancelled`, `excluded`). Clasificación y automatización siguen siendo campos independientes. El ID y enlace de HU ya no comparten el campo del bug. Se muestra un ID corto del caso y un nombre legible; su referencia técnica completa permanece en el detalle.

Los bugs se guardan en `project_bugs`. Los bloques y casos contienen `bugKey`, una identidad interna estable aunque se corrija el ID externo. La API devuelve proyecciones para mostrar el mismo bug en sus distintas vistas. Las escrituras usan la versión del bug, sin cambiar versiones de casos que no se editaron. Un cliente con una proyección antigua no puede sobrescribir el registro actualizado.

Los estados del bug son activo, por confirmar, listo para retest, corregido, cerrado y cancelado. El filtro inicial excluye cerrados y cancelados; los corregidos permanecen visibles para confirmar su validación. Aprobar un caso propone revisar su bug. Nunca se cierran bugs ni se aprueban los demás casos automáticamente. Un caso fallado de automatización tampoco crea por sí solo un bug funcional.

El detalle permite corregir ID y enlace. Se valida su correspondencia para Azure y se rechazan duplicados de la misma identidad externa dentro del proyecto. La identidad de Azure incluye organización y proyecto. La conexión es interna: estas acciones no escriben en Azure ni Jira. Actualmente un caso tiene como máximo un bug relacionado; varios casos pueden compartirlo.

## Indicadores QA

El resumen considera casos de páginas activas del proyecto. Cada porcentaje muestra fórmula, numerador y denominador; al pulsarlo se abre una lista paginada. No tener denominador se muestra como indicador sin datos.

| Indicador            | Numerador                                                                                   | Denominador      |
| -------------------- | ------------------------------------------------------------------------------------------- | ---------------- |
| Ejecución            | Aprobados + fallados                                                                        | Casos aplicables |
| Aprobación funcional | Aprobados                                                                                   | Casos aplicables |
| Trabajo resuelto     | Casos aprobados o con cierre administrativo, cancelación o exclusión, contados una sola vez | Todos los casos  |

Aplicables excluye cancelados y fuera de alcance. Un cierre administrativo sin resultado confirmado sigue siendo aplicable y por revisar: resolver el trabajo no equivale a aprobar su funcionalidad. Bloqueados, en ejecución, por revisar y pendientes de retest no suman al numerador de ejecución.

El avance general del proyecto y los bloques de progreso siguen midiendo trabajo resuelto, incluyendo tareas cuando existen. Los tres indicadores QA solo cuentan casos. El alcance del bloque de progreso puede ser página o proyecto. El comparativo por módulo y los accesos de atención ayudan a encontrar bloqueos, retests y resultados pendientes de aclaración.

La fecha del resumen corresponde a la última actualización de las páginas, no a una fecha de ejecución inferida. La fecha de cada bug corresponde a su propio registro.

## Notas y auditoría

Compartir la última nota de un caso es una acción explícita: agrega la referencia y la nota al bug sin sustituir notas previas. Repetir inmediatamente la misma acción no duplica el contenido. Si se supera el límite del campo se rechaza la operación, sin truncar notas.

Los cambios de campos principales de casos y bugs se registran con autor, fecha, valores anteriores y nuevos. El detalle muestra los últimos 50 eventos. La copia de migración conserva todos los bloques originales, pero no se expone mediante la consulta de histórico de casos. Esta auditoría todavía no representa un historial de ejecuciones con release, ambiente y evidencias.

## Migración y operación

SQLite pasa a esquema 4 y PostgreSQL a esquema 3. La inicialización añade `project_bugs`, `audit_events` y `consistency_migrations`. Antes de transformar cada página QA, guarda sus bloques originales y versión en un evento `page-snapshot`. Los casos conservan pasos, notas, metadatos e histórico; las copias mutables del bug se sustituyen por referencias. Se conservan incluso los bloques de páginas en papelera. Las páginas ajenas a QA no se transforman.

`PASS` se migra a aprobado, `FAIL`/`BUG`/`BUG RELACIONADO` a fallado y `CORREGIDO` a pendiente de retest, conservando `originalStatus`. `CERRADO` es un cierre administrativo por revisar; cancelados y no aplicables se excluyen de aprobación. Los valores ambiguos requieren revisión. No se deduce una ejecución exitosa a partir de un ajuste técnico.

Fuentes de bugs con estados o notas contradictorios generan una advertencia y conservan las variantes originales para revisión. La migración es transaccional por proyecto e idempotente. Incrementa la versión de cada página transformada para rechazar guardados de ventanas anteriores; recarga esas ventanas antes de seguir editando. Se conserva la fecha anterior de las páginas.

Se verificó previamente en una copia aislada de producción: 23 páginas, 220 casos, 64 pasos y 15 copias originales; ningún campo original de los casos se perdió y una segunda ejecución no alteró bloques ni versiones. La batería automatizada cubre SQLite, PostgreSQL, privacidad, concurrencia e interfaz.

Un rollback requiere una versión compatible con el esquema 3 de PostgreSQL y los registros canónicos. Volver directamente al binario anterior no es compatible. Las copias de bloques son una protección para la migración, no reemplazan un respaldo completo ni restauran automáticamente modificaciones posteriores. No elimines tablas ni restaures bloques sobre trabajo nuevo para revertir una entrega.
