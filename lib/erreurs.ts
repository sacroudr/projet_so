import type { CodeMessage, DocumentDbs } from './messages';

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
  /** Nature du fichier, quand il relève d'un autre onglet du site (D2-10) ; voir RENVOIS. */
  readonly renvoi: DocumentDbs | undefined;

  constructor(code: CodeMessage, message: string, renvoi?: DocumentDbs) {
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
