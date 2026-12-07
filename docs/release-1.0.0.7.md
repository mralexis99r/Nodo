# Nodo 1.0.0.7

## Cancelados y No aplica

Los reportes de progreso muestran **Cancelado** y **No aplica** como categorías independientes, con acceso a los registros de la página o de todo el proyecto. Cada registro pertenece a una sola categoría: estos casos ya no aparecen también como Completados en el desglose. El porcentaje de trabajo resuelto conserva su fórmula, que incluye completados y cierres sin acción pendiente. La ejecución y la aprobación funcional excluyen cancelados y no aplicables.

El resumen QA incluye ambos conteos y su detalle, también en el comparativo por módulo. Las gráficas por estado respetan la situación del caso antes de agrupar su resultado: un caso fallado que se marca No aplica aparece en esa categoría y conserva su resultado registrado.

El registro de bugs admite **No aplica** como estado propio, distinto de Cancelado. El filtro muestra un conteo por estado para el alcance elegido. Cancelados y No aplica permanecen consultables, conservan comentarios, historial y casos vinculados, y no aparecen en Sin resolver ni como trabajo pendiente. Cambiar el estado del bug no cambia el resultado QA de sus casos.

Las etiquetas, filtros y detalles están disponibles en español e inglés. La distribución de los indicadores se adapta al ancho disponible.

## Compatibilidad y validación

No hay cambios de esquema ni transformación masiva de datos. Los bugs que una versión anterior ya guardó como Cancelado conservan ese valor: no se puede deducir si originalmente eran No aplica. Se pueden reclasificar desde su detalle sin perder relaciones ni historial. Los registros de origen que todavía contienen `NO APLICA` se interpretan con el estado independiente al importarlos.

Se prueban los desgloses sin duplicados, ambos alcances, métricas sin aprobación artificial, gráficas, filtros y detalles en ambos idiomas, conservación de resultados y vínculos, auditoría y persistencia en SQLite y PostgreSQL.
