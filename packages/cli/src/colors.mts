import { InspectColor, styleText } from "node:util";

export type TextStyle = string;

export type StyledType =
  | "description"
  | "instructions"
  | "placeholder"
  | "header"
  | "subHeader"
  | "number"
  | "elementName"
  | "elementNameRef"
  | "nodeType"
  | "nodeTypeRef"
  | "nodeTypeAny"
  | "edgeType"
  | "edgeTypeRef"
  | "propertyName"
  | "propertyType"
  | "propertyValue"
  | "propertyRequired"
  | "sectionPrefix"
  | "sectionHeading"
  | "filePath"

export type StyleOptions = Record<StyledType, TextStyle | TextStyle[] | StyledType>;

export const DEFAULT_STYLE_OPTIONS: StyleOptions = {
  placeholder: ['gray'],
  description: ['white', 'italic'],
  instructions: ['gray'],
  header: ['green', 'bold'],
  subHeader: ['green'],
  number: ['blue'],
  elementName: ['magenta'],
  elementNameRef: ['magenta'],
  nodeType: ['bold', 'red'],
  nodeTypeRef: ['white'],
  nodeTypeAny: 'placeholder',
  edgeType: ['yellow'],
  edgeTypeRef: 'edgeType',
  propertyName: ['blue'],
  propertyType: ['cyan'],
  propertyValue: ['gray'],
  propertyRequired: ['blue'],
  sectionPrefix: ['gray'],
  sectionHeading: ['white'],
  filePath: ['gray']
};

export function resolveStyleOption(styleOptions: StyleOptions, key: StyledType): TextStyle[] {
  const recursionLimit = 10;
  for (let i = 0; i < recursionLimit; i++) {
    const value = styleOptions[key];
    if (typeof value === "string" && value in styleOptions) {
      key = value as StyledType;
      continue;
    } else if (typeof value === "string") {
      return [value];
    } else if (Array.isArray(value)) {
      return value;
    }
    throw new Error(`Invalid style for key '${key}': ${JSON.stringify(styleOptions[key])}`);
  }
  throw new Error(`Failed to resolve style for key '${key}' within recursion limit`);
}

export function resolveStyleOptions(styleOptions: StyleOptions): Record<StyledType, TextStyle[]> {
  const resolved: Record<StyledType, TextStyle[]> = {} as Record<StyledType, TextStyle[]>;
  for (const key in styleOptions) {
    const resolvedValue = resolveStyleOption(styleOptions, key as StyledType);
    resolved[key as StyledType] = resolvedValue;
  }
  return resolved;
}

export type Formatter<Options extends Record<string, TextStyle | TextStyle[]>> = {
  [Key in keyof Options]: {
    (text: string): string;
    (text: string | null): string | null;
  };
};

export function createFormatter(styleOptions: StyleOptions, color: boolean): Formatter<StyleOptions> {
  const resolved = resolveStyleOptions(styleOptions as StyleOptions);
  const formatter: Partial<Formatter<StyleOptions>> = {};
  for (const key in resolved) {
    const styles = resolved[key as StyledType];
    formatter[key as keyof StyleOptions] = (styles.length == 0 || !color ? (text: string | null) => text : (text: string | null) => {
      return text ? styleText(styles as InspectColor[], text) : text;
    }) as {
      (text: string): string;
      (text: string | null): string | null;
    };
  }
  return formatter as Formatter<StyleOptions>;
}
