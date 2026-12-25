export type Engine = 'phaser' | 'three' | 'godot' | 'dom' | 'none';
export type ComponentKind = 'core' | 'engine-adapter' | 'ui' | 'template' | 'asset-pack' | 'library';
export type ReservedSourceName = 'official' | 'community' | 'gh';
export type Rating = 'G' | 'P' | 'PG12' | 'PG15' | 'R';
export type ComponentCapability = 'contexts' | 'cardTools' | 'saves' | 'archive' | 'shared' | 'rooms';
export type LocalizedText = Record<string, string> & { 'zh-Hant': string; en: string };

export interface SourceManifest {
  protocol: 1;
  name: string;
  title: LocalizedText;
  owner: string;
  contact: string;
  license: string;
  components: string[];
}

export interface GitHubHosting {
  repo: string;
  ref: string;
  root: string;
}
export type CardHosting = { assets: 'library' } | { assets: 'github'; github: GitHubHosting };
export type GameTagLocale = 'en' | 'zh-Hant' | 'zh-Hans' | 'ja' | 'ko';
export interface GameTagCatalog {
  retrievedAt: string;
  defaultPopularLimit: number;
  /** Steam Store popularity order. */
  tags: Array<{
    id: number;
    names: Record<GameTagLocale, string>;
    adult: boolean;
  }>;
}

export interface GameCardFields {
  game?: {
    engine: Engine;
    /** One to twenty distinct tag IDs in author order, from the pinned catalog. */
    tags: number[];
    /** Ordered image paths relative to the card folder. */
    promoImages?: string[];
  };
  hosting?: CardHosting;
}

export interface ComponentManifest {
  id: string;
  version: string;
  kind: ComponentKind;
  engine: Engine;
  license?: string;
  authors: string[];
  title: LocalizedText;
  summary: LocalizedText;
  keywords?: string[];
  rating: Rating;
  cover: string;
  screenshots?: string[];
  demoCard?: string;
  requires: {
    protocol: 1 | 2 | 3;
    capabilities: ComponentCapability[];
    components: Record<string, string>;
  };
  entry?: string;
  files: Array<{ path: string; bytes: number; sha256: string; license?: string }>;
  provides: {
    commands: string[];
    events: string[];
    contexts: string[];
    tools: string[];
    variables: string | null;
  };
  saveVersion: number;
  agentGuide: string;
}

export interface SourceIndex {
  protocol: 1;
  components: SourceIndexEntry[];
}

export interface SourceIndexEntry extends Pick<ComponentManifest, 'id' | 'version' | 'kind' | 'engine' | 'title' | 'summary' | 'keywords' | 'rating'> {
  license: string;
  dir: string;
}

export interface ComponentLock {
  lock: 1;
  components: Array<{
    id: string;
    version: string;
    source: string;
    commit: string;
    manifestSha256: string;
    dir: string;
    files: Array<{ path: string; sha256: string }>;
  }>;
  hosting: { assets: 'library'; github?: null } | { assets: 'github'; github: GitHubHosting & { commit?: string } };
}

export type AssetKind = 'image' | 'audio' | 'video' | 'font' | 'script' | 'wasm' | 'pck' | 'json';
export interface AssetEntry {
  path: string;
  bytes: number;
  sha256: string;
  group: string;
  kind: AssetKind;
  aiGenerated: boolean;
  url?: string;
}
export interface AssetManifest {
  version: 1;
  assets: Record<string, AssetEntry>;
}
