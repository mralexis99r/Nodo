# Nodo 1.0.0.4

## Listas de casos sin pasos

Dentro de un proyecto, **Cargar lista de casos** importa de forma masiva el ID, nombre, referencia y enlace original del caso. Los casos nuevos quedan Sin ejecutar y pueden actualizarse individualmente o con la selección múltiple existente. Esta carga no importa pasos, resultados esperados, adjuntos ni resultados de ejecuciones de Azure.

Hay tres fuentes: consulta de una suite de Azure Test Plans, archivo CSV/TSV y columnas ID y Title o Título pegadas desde el portapapeles. En todos los casos se solicita el enlace de la suite para identificar la organización y el proyecto y construir los enlaces a los casos. Se puede elegir una página existente o un módulo nuevo. La importación de matrices Excel anterior sigue disponible como una función independiente.

Los nombres con referencia MTC conservan su nomenclatura. Los nombres sin referencia reciben `MTC_<ID de Azure>`. Una referencia ATC ya presente en el nombre se conserva; su automatización queda por revisar. El ID del caso de Azure se guarda separado del ID de HU y del ID de bug. El nombre y el ID externo pueden buscarse desde la tabla.

## Recargas y conservación

Se reconocen casos existentes por organización, proyecto e ID de Azure. Repetir una carga añade únicamente casos nuevos y conserva estados, notas, históricos, nombres y vínculos de los que ya existían. No realiza sincronización automática de nombres ni resultados. Si un caso solo existe en la papelera, se pide recuperar su página antes de cargarlo nuevamente. La vista muestra cuántos casos se agregaron y cuántos ya existían.

Las escrituras son transaccionales y se serializan por propietario para evitar duplicados en cargas concurrentes. La página de destino conserva sus bloques anteriores. Se permiten hasta 500 casos por tabla; si la carga excede ese límite, se rechaza sin insertar una parte de la lista.

## Consulta de Azure

La consulta directa es una operación puntual mediante la API de solo lectura de Test Plans. Requiere un PAT autorizado por la organización con lectura de Test Management. Nodo no crea credenciales ni cambia permisos de Azure. El token se utiliza para la consulta, se elimina del formulario al terminar y no se guarda en la base de datos, en preferencias ni en archivos. No debe compartirse en chats ni añadirse a Git.

La implementación solicita títulos de los casos de la suite seleccionada, sigue la paginación y no incluye suites hijas automáticamente. No cambia asignaciones, casos ni estatus en Azure. Los estatus que se editan después pertenecen a Nodo. Un estado de definición de Azure no se interpreta como prueba aprobada.

Se validan origen HTTPS, dominio, organización, proyecto, plan y suite; el servidor construye la URL de la API y rechaza redirecciones. Hay límites de consulta por usuario, tiempo de espera y tamaño. Los archivos se interpretan en el navegador y únicamente los IDs y nombres seleccionados se envían al servidor. Si la organización no permite ese acceso, CSV y pegado funcionan sin token. No se ha validado una conexión con una suite corporativa real sin una credencial autorizada del usuario.

Para una conexión persistente de producción, la autenticación con Microsoft Entra y la política de actualización siguen pendientes; este PAT puntual no constituye una sesión permanente con Azure. Referencias oficiales: [casos de una suite](https://learn.microsoft.com/en-us/rest/api/azure/devops/testplan/suite-test-case/get-test-case-list?view=azure-devops-rest-7.1) y [opciones de autenticación](https://learn.microsoft.com/en-us/azure/devops/integrate/get-started/authentication/authentication-guidance?view=azure-devops).

## Compatibilidad

No hay una migración de base de datos nueva: SQLite sigue en esquema 5 y PostgreSQL en esquema 4. Los registros nuevos incluyen `sourceCaseId` y `sourceCaseUrl`; las páginas y los casos anteriores no se transforman. Los enlaces de origen se muestran en el detalle y en las listas de progreso. Estas últimas muestran el resultado actual del caso en lugar de su estado legado.

También se corrigió la detección de extensión al elegir un archivo en el importador anterior. Se validan CSV con comillas y pasos de continuación, errores de Azure, token temporal, privacidad, carga concurrente, conservación de estados, papelera e importación en PostgreSQL. La versión visible es 1.0.0.4 y el paquete npm usa `1.0.0-4`.
