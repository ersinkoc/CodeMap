/**
 * Core type definitions for @oxog/codemap.
 *
 * All types are readonly to enforce immutability in scan results.
 * Optional properties include `| undefined` for exactOptionalPropertyTypes compatibility.
 * @module
 */

// ─── Language & Format Identifiers ───────────────────────────────────

/** Supported language identifiers */
export type LanguageId =
  | 'typescript'
  | 'go'
  | 'python'
  | 'rust'
  | 'php'
  | 'java'
  | 'csharp'
  | 'kotlin'
  | 'swift'
  | 'ruby'
  | 'dart';

/** Available output format types */
export type FormatType = 'compact' | 'json' | 'markdown' | 'llms-txt';

// ─── Configuration ───────────────────────────────────────────────────

/**
 * Watch mode configuration (`watch` in a config file). Setting it does not
 * start watch mode by itself; run `codemap --watch`.
 */
export interface WatchConfig {
  /** Milliseconds to wait after the last change before rescanning (default 300; `--debounce` overrides it). */
  readonly debounce?: number | undefined;
  /**
   * Poll the source files for changes instead of using `fs.watch` — for network
   * drives, containers and other file systems where native events are missed.
   */
  readonly polling?: boolean | undefined;
  /** Polling interval in milliseconds when `polling` is true (default 1000). */
  readonly interval?: number | undefined;
}

/** Configuration for codemap */
export interface CodemapConfig {
  readonly root: string;
  readonly output: string;
  readonly format: FormatType | readonly FormatType[];
  readonly languages?: readonly LanguageId[] | undefined;
  readonly ignore?: readonly string[] | undefined;
  readonly incremental?: boolean | undefined;
  readonly watch?: WatchConfig | boolean | undefined;
  readonly complexity?: boolean | undefined;
  /**
   * @deprecated Has no effect: token estimates (`estimatedTokens`,
   * `stats.totalTokens`) are always computed. Kept for compatibility.
   */
  readonly tokenCounts?: boolean | undefined;
  readonly monorepo?: boolean | undefined;
}

/** Scan options (subset of config for scan() API) */
export interface ScanOptions {
  readonly format?: FormatType | readonly FormatType[] | undefined;
  readonly incremental?: boolean | undefined;
  readonly complexity?: boolean | undefined;
  /**
   * @deprecated Has no effect: token estimates are always computed. Kept for compatibility.
   */
  readonly tokenCounts?: boolean | undefined;
  readonly monorepo?: boolean | undefined;
  readonly ignore?: readonly string[] | undefined;
  readonly languages?: readonly LanguageId[] | undefined;
}

// ─── Analysis Results ────────────────────────────────────────────────

/** Parameter information */
export interface ParamInfo {
  readonly name: string;
  readonly type: string;
  readonly optional?: boolean | undefined;
  readonly defaultValue?: string | undefined;
}

/** Property information */
export interface PropertyInfo {
  readonly name: string;
  readonly type: string;
  readonly scope?: 'public' | 'protected' | 'private' | undefined;
  readonly static?: boolean | undefined;
  readonly readonly?: boolean | undefined;
  readonly optional?: boolean | undefined;
}

/** Function/method information */
export interface FunctionInfo {
  readonly name: string;
  readonly params: readonly ParamInfo[];
  readonly returnType: string;
  readonly exported: boolean;
  readonly async?: boolean | undefined;
  readonly generator?: boolean | undefined;
  readonly static?: boolean | undefined;
  readonly scope?: 'public' | 'protected' | 'private' | undefined;
  readonly complexity?: number | undefined;
  readonly loc: number;
  readonly decorators?: readonly string[] | undefined;
}

/** Class information */
export interface ClassInfo {
  readonly name: string;
  readonly extends?: string | undefined;
  readonly implements?: readonly string[] | undefined;
  readonly methods: readonly FunctionInfo[];
  readonly properties: readonly PropertyInfo[];
  readonly exported: boolean;
  readonly abstract?: boolean | undefined;
  readonly decorators?: readonly string[] | undefined;
  readonly loc: number;
}

/** Interface information */
export interface InterfaceInfo {
  readonly name: string;
  readonly extends?: readonly string[] | undefined;
  readonly properties: readonly PropertyInfo[];
  readonly methods?: readonly FunctionInfo[] | undefined;
  readonly exported: boolean;
  readonly generics?: readonly string[] | undefined;
}

/** Type alias information */
export interface TypeInfo {
  readonly name: string;
  readonly type: string;
  readonly exported: boolean;
  readonly generics?: readonly string[] | undefined;
}

/** Enum information */
export interface EnumInfo {
  readonly name: string;
  readonly members: readonly string[];
  readonly exported: boolean;
}

/** Constant information */
export interface ConstantInfo {
  readonly name: string;
  readonly type: string;
  readonly exported: boolean;
}

/** React component information */
export interface ComponentInfo extends FunctionInfo {
  readonly kind: 'component';
}

/** React hook information */
export interface HookInfo extends FunctionInfo {
  readonly kind: 'hook';
}

/** Struct information (Go, Rust, C#) */
export interface StructInfo {
  readonly name: string;
  readonly fields: readonly PropertyInfo[];
  readonly methods: readonly FunctionInfo[];
  readonly exported: boolean;
  readonly derives?: readonly string[] | undefined;
  readonly embeds?: readonly string[] | undefined;
  readonly generics?: readonly string[] | undefined;
}

/** Trait information (Rust, PHP) */
export interface TraitInfo {
  readonly name: string;
  readonly methods: readonly FunctionInfo[];
  readonly exported: boolean;
  readonly superTraits?: readonly string[] | undefined;
  readonly generics?: readonly string[] | undefined;
}

/** Import information */
export interface ImportInfo {
  readonly from: string;
  readonly names: readonly string[];
  readonly kind: 'internal' | 'external';
  readonly isTypeOnly?: boolean | undefined;
}

/** Export information */
export interface ExportInfo {
  readonly from?: string | undefined;
  readonly names: readonly string[];
  readonly isReExport: boolean;
}

/** Package/namespace information */
export interface PackageInfo {
  readonly name: string;
  readonly path: string;
}

/** Analysis result for a single file */
export interface FileAnalysis {
  readonly path: string;
  readonly language: LanguageId;
  readonly loc: number;
  readonly estimatedTokens: number;
  readonly complexity?: number | undefined;
  readonly imports: readonly ImportInfo[];
  readonly exports: readonly ExportInfo[];
  readonly functions: readonly FunctionInfo[];
  readonly classes: readonly ClassInfo[];
  readonly interfaces: readonly InterfaceInfo[];
  readonly types: readonly TypeInfo[];
  readonly enums: readonly EnumInfo[];
  readonly constants: readonly ConstantInfo[];
  readonly components?: readonly ComponentInfo[] | undefined;
  readonly hooks?: readonly HookInfo[] | undefined;
  readonly structs?: readonly StructInfo[] | undefined;
  readonly traits?: readonly TraitInfo[] | undefined;
  readonly packages?: readonly PackageInfo[] | undefined;
}

/** Scan statistics */
export interface ScanStats {
  readonly fileCount: number;
  readonly totalLoc: number;
  readonly totalTokens: number;
  readonly languageBreakdown: Readonly<Record<string, number>>;
  readonly scanDurationMs: number;
  readonly incremental: boolean;
  readonly changedFiles?: number | undefined;
}

/** Result of code analysis — reverse deps, orphans, unused, circular */
export interface CodeAnalysis {
  /** Reverse dependency graph: file → files that import it */
  readonly reverseDeps: Readonly<Record<string, readonly string[]>>;
  /** Files not imported by any other file */
  readonly orphanFiles: readonly string[];
  /** Exported symbols that are never imported anywhere */
  readonly unusedExports: readonly UnusedExport[];
  /** Circular dependency chains detected */
  readonly circularDeps: ReadonlyArray<readonly string[]>;
  /** Entry points detected from package.json */
  readonly entryPoints: readonly string[];
}

/** An exported symbol that is never imported */
export interface UnusedExport {
  readonly file: string;
  readonly name: string;
}

/** Result of scanning a codebase */
export interface ScanResult {
  readonly root: string;
  readonly timestamp: string;
  readonly files: readonly FileAnalysis[];
  readonly dependencyGraph: Readonly<Record<string, readonly string[]>>;
  readonly externalDeps: Readonly<Record<string, readonly string[]>>;
  readonly stats: ScanStats;
  readonly output?: string | undefined;
  readonly workspaces?: Readonly<Record<string, ScanResult>> | undefined;
  /** Deep code analysis results (reverse deps, orphans, unused exports, circular deps) */
  readonly analysis?: CodeAnalysis | undefined;
}

// ─── Plugin System ───────────────────────────────────────────────────

/** Shared scanning context */
export interface CodemapContext {
  readonly config: CodemapConfig;
  readonly files: FileAnalysis[];
  readonly dependencyGraph: Record<string, string[]>;
  readonly externalDeps: Record<string, string[]>;
}

export interface LanguageParser {
  /**
   * Parser id. A parser named like a built-in language (`'typescript'`, `'go'`, …)
   * replaces that language's parser for all of its extensions.
   */
  readonly name: string;
  /**
   * File extensions handled by this parser (e.g. `['.lua']`). For a parser with
   * a new name, extensions that are not built in are added to file discovery
   * and dispatched to it; built-in extensions stay with their built-in language.
   */
  readonly extensions: readonly string[];
  parse: (content: string, filePath: string) => FileAnalysis;
}

export interface OutputFormatter {
  readonly name: string;
  readonly extension: string;
  format: (result: ScanResult, options?: Record<string, unknown>) => string;
}

export interface CodemapPlugin<TContext = CodemapContext> {
  readonly name: string;
  readonly version: string;
  readonly dependencies?: readonly string[] | undefined;
  install: (kernel: CodemapKernel<TContext>) => void;
  onInit?: ((context: TContext) => void | Promise<void>) | undefined;
  onScanComplete?: ((result: ScanResult) => void | Promise<void>) | undefined;
  onDestroy?: (() => void | Promise<void>) | undefined;
  onError?: ((error: Error) => void) | undefined;
}

export type KernelEvent =
  | 'plugin:registered'
  | 'plugin:unregistered'
  | 'scan:start'
  | 'scan:file'
  | 'scan:complete'
  | 'scan:error'
  | 'watch:change'
  | 'watch:error';

export type EventListener = (...args: unknown[]) => void;

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- type parameter kept for API compatibility
export interface CodemapKernel<TContext = CodemapContext> {
  registerParser(parser: LanguageParser): void;
  registerFormatter(formatter: OutputFormatter): void;
  getParser(name: string): LanguageParser | undefined;
  getParserForExtension(ext: string): LanguageParser | undefined;
  getFormatter(name: string): OutputFormatter | undefined;
  listParsers(): readonly LanguageParser[];
  listFormatters(): readonly OutputFormatter[];
  emit(event: KernelEvent, ...args: unknown[]): void;
  on(event: KernelEvent, listener: EventListener): void;
  off(event: KernelEvent, listener: EventListener): void;
  getConfig(): CodemapConfig;
}

export interface WatchEvent {
  readonly changedFiles: readonly string[];
  readonly map: ScanResult;
  readonly timestamp: string;
}

export interface CodemapWatcher {
  on(event: 'change', listener: (event: WatchEvent) => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
  close(): void;
}
