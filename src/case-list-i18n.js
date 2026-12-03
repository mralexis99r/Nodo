export const caseListMessages = {
  es: {
    caseListTitle: 'Cargar lista de casos',
    caseListHelp:
      'Importa ID, nombre y enlace. Los casos nuevos quedan sin ejecutar para actualizar sus estados en Nodo. No se importan pasos de prueba.',
    caseListSuite: 'Enlace de la suite de Azure',
    caseListSource: 'Origen de la lista',
    caseListModes: { azure: 'Consultar Azure', file: 'Archivo CSV', paste: 'Pegar ID y nombre' },
    caseListToken: 'Token temporal de acceso de Azure (PAT)',
    caseListTokenHelp:
      'Usa un token autorizado por tu organización con lectura de Test Management. Se utiliza para esta consulta y no se guarda en Nodo. También puedes cargar un CSV o pegar la lista sin token.',
    caseListFile: 'Listado exportado de Azure (CSV o TSV)',
    caseListPaste: 'Lista de casos (columnas ID y Title o Título)',
    caseListLoad: 'Consultar casos',
    caseListCount: { one: '{count} caso para cargar', other: '{count} casos para cargar' },
    caseListId: 'ID de Azure',
    caseListName: 'Nombre del caso',
    caseListTarget: 'Módulo o página de destino',
    caseListNewModule: 'Crear módulo nuevo',
    caseListImport: 'Cargar casos',
    caseListPreserve:
      'Los casos que ya existen en el proyecto conservan sus estados, notas e históricos. La consulta no modifica Azure.',
    caseListDone: 'Se agregaron {added} casos. {existing} ya existían y se conservaron.',
    caseListOpen: 'Abrir casos',
    caseListOriginal: 'Caso en Azure',
  },
  en: {
    caseListTitle: 'Load case list',
    caseListHelp:
      'Import IDs, names and links. New cases start as not run so you can update their results in Nodo. Test steps are not imported.',
    caseListSuite: 'Azure suite link',
    caseListSource: 'List source',
    caseListModes: { azure: 'Query Azure', file: 'CSV file', paste: 'Paste IDs and names' },
    caseListToken: 'Temporary Azure access token (PAT)',
    caseListTokenHelp:
      'Use an organization-approved token with Test Management read access. It is used for this query and is not stored in Nodo. You can also upload a CSV or paste the list without a token.',
    caseListFile: 'List exported from Azure (CSV or TSV)',
    caseListPaste: 'Case list (ID and Title columns)',
    caseListLoad: 'Query cases',
    caseListCount: { one: '{count} case to load', other: '{count} cases to load' },
    caseListId: 'Azure ID',
    caseListName: 'Case name',
    caseListTarget: 'Target module or page',
    caseListNewModule: 'Create a new module',
    caseListImport: 'Load cases',
    caseListPreserve:
      'Cases already in the project retain their results, notes and history. The query does not change Azure.',
    caseListDone: 'Added {added} cases. {existing} already existed and were preserved.',
    caseListOpen: 'Open cases',
    caseListOriginal: 'Case in Azure',
  },
};
