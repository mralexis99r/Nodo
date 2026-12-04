# Nodo 1.0.0.5

## Varios bugs por caso QA

Un caso puede vincular hasta 100 bugs existentes del mismo proyecto. En su detalle se muestran ID, título, estado y enlace de cada bug. El selector agrega vínculos sin reemplazar los anteriores; cada botón **Quitar vínculo** afecta únicamente a esa relación y no elimina el bug. La tabla muestra todos los IDs y permite buscarlos.

El caso aparece en **Casos vinculados** de cada bug, tanto en el reporte de su página como en el del proyecto. Cambiar el estado de un bug o agregar o quitar vínculos no cambia el resultado QA. Compartir la última nota requiere elegir el bug destinatario cuando hay varios vinculados.

## Compatibilidad y persistencia

Las relaciones se guardan como `bugKeys` en los bloques de casos; el contenido de cada bug sigue en su registro canónico del proyecto. Los datos proyectados `defects` se calculan al leer y no pueden sobrescribir el estado o las notas de los bugs durante el guardado del caso. `bugKey` y `defect` siguen disponibles como compatibilidad con la relación singular anterior.

Una lista vacía desvincula todos los bugs y prevalece sobre cualquier proyección antigua. Los vínculos anteriores se leen como una lista sin modificar los registros almacenados al iniciar. No hay migración SQL nueva: SQLite permanece en esquema 5 y PostgreSQL en esquema 4. No se reconstruyen automáticamente vínculos que ya se hubieran reemplazado antes de esta entrega.

Se validan privacidad por proyecto, duplicados, versiones concurrentes, desvinculación sin eliminación, historial de cambios, selección del destinatario de notas y duplicación de páginas y proyectos.

## Validación del feedback

Las pruebas reproducen MTC_FT_005 / 397932 con los bugs 398624 y 398626: ambos tienen un caso vinculado y el caso permanece Fallado. Se valida el flujo de interfaz y su persistencia en SQLite y PostgreSQL. Estos datos son un escenario de prueba aislado; la publicación no modifica automáticamente los vínculos del espacio del usuario.
