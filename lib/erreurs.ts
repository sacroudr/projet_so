import type { CodeMessage, Outil } from './messages';

/** Erreur levée par les stubs du socle tant que la fonction n'est pas écrite. */
export class NonImplementeError extends Error {
  constructor(fonction: string) {
    super(`${fonction} : non implémenté`);
    this.name = 'NonImplementeError';
  }
}

/** Erreur métier bloquante, portant un code de message utilisateur (voir messages.ts). */
export class ErreurLecture extends Error {
  readonly code: CodeMessage;
  /** Onglet du site qui traite ce fichier, quand il s'est trompé de page (D2-10). */
  readonly renvoi: Outil | undefined;

  constructor(code: CodeMessage, message: string, renvoi?: Outil) {
    super(message);
    this.name = 'ErreurLecture';
    this.code = code;
    this.renvoi = renvoi;
  }
}

/** Texte qui ne respecte pas le format attendu (ex. nombre français mal formé). */
export class FormatInvalideError extends Error {
  readonly texte: string;

  constructor(texte: string, attendu: string) {
    super(`« ${texte} » n'est pas ${attendu}`);
    this.name = 'FormatInvalideError';
    this.texte = texte;
  }
}
