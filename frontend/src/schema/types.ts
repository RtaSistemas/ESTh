// Tipos do modelo interno, espelhando backend/app/schema/es_de_elements.py
// e o payload de GET /schema. Mantidos em sincronia manualmente por ora;
// gerar isso automaticamente do backend é candidato a melhoria futura.

export type PropType =
  | "NORMALIZED_PAIR"
  | "PATH"
  | "BOOLEAN"
  | "COLOR"
  | "UNSIGNED_INTEGER"
  | "FLOAT"
  | "STRING";

export interface PropertyDef {
  name: string;
  type: PropType;
  default: unknown;
  minValue: number | null;
  maxValue: number | null;
  validValues: string[] | null;
  onlyWhen: string | null;
}

export interface ElementDef {
  group: "primary" | "secondary";
  views: ("system" | "gamelist")[];
  instancesPerView: "single" | "multiple";
  defaultZIndex: number;
  properties: PropertyDef[];
}

export interface Schema {
  referenceResolution: [number, number];
  elements: Record<string, ElementDef>;
}

export interface ThemeElement {
  type: string;
  name: string;
  properties: Record<string, unknown>;
  // Posição no arquivo importado; ausente em elemento criado no editor.
  // O backend usa para achar o trecho a alterar — nunca mudar nem copiar.
  ref?: number;
  // Só em um elemento movido ou copiado: [propriedade, texto, atributos] como
  // estavam no tema. O export usa o texto onde a propriedade não mudou.
  base?: Array<[string, string, Record<string, string>]>;
}

export type ViewName = "system" | "gamelist";

/** Mudanças em elementos que não estão em `views`: os includes e os blocos do theme.xml. */
export interface FileEdits {
  // O texto do arquivo antes das edições; no theme.xml, é o `source` do modelo.
  source?: string;
  // A versão que está no disco, se o editor mudou o próprio `source` (ao criar uma
  // variante, por exemplo); vazia para um arquivo novo.
  revision?: string;
  // Posição do elemento no arquivo (`place`) -> propriedade -> valor.
  edits: Record<string, Record<string, unknown>>;
  // Posição da variável no arquivo -> texto.
  variables?: Record<string, string>;
  // Chave -> variável nova. `container` é a posição do bloco, contando também os de esquemas de cores.
  newVariables?: Record<string, { container: number; name: string; text: string }>;
  // Posição do elemento -> nome novo.
  names?: Record<string, string>;
  // Posições dos elementos removidos.
  removed?: number[];
  // Chave -> elemento novo. `container` é a posição do bloco no arquivo.
  added?: Record<string, ThemeElement & { container: number; view: ViewName }>;
}

export interface ThemeModel {
  views: Record<ViewName, ThemeElement[]>;
  warnings: string[];
  // Variáveis globais do tema (bloco <variables> direto sob <theme>),
  // independentes de colorScheme — ex: paths de fonte, spacerImage.
  // Mescladas com as variáveis específicas do colorScheme selecionado
  // (variablesByScheme) antes de resolver COLOR/PATH pro canvas.
  variables: Record<string, string>;
  // Texto do theme.xml importado; ausente em tema criado no editor. O export
  // altera só o que foi editado neste texto, então nada mais se perde.
  source?: string;
  // Pasta de onde o tema veio. Fica no modelo, e não ao lado, para o Desfazer
  // nunca juntar o conteúdo de um tema com a pasta de outro.
  folder?: string;
  // Caminho no tema -> edições nele.
  files?: Record<string, FileEdits>;
}

export interface ColorSchemeInfo {
  name: string;
  displayName: string;
}

// Um valor de propriedade COLOR/PATH pode ser um literal ("FFFFFFFF"), uma
// referência de variável inteira ("${gameNameColor}") ou uma variável
// embutida no meio de uma string maior ("./_inc/images/${bgGradient}") —
// achado testando com o theme.xml real do Iconic. Substitui toda ocorrência
// de "${nome}" encontrada; o que não tiver variável correspondente fica
// como está (referência não resolvida, não um erro).
export function resolveVariable(
  rawValue: string,
  variables: Record<string, string> | undefined
): string {
  if (!variables) return rawValue;
  return rawValue.replace(/\$\{([^}]+)\}/g, (whole, name) => variables[name] ?? whole);
}
