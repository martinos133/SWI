/** Náhrada `next/navigation`: presmerovanie sa v teste prejaví ako výnimka s cieľovou adresou. */
export class Redirect extends Error {
  constructor(public readonly url: string) {
    super(`presmerovanie na ${url}`);
  }
}

export function redirect(url: string): never {
  throw new Redirect(url);
}

export function notFound(): never {
  throw new Redirect("404");
}
