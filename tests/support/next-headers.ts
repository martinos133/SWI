/** Náhrada `next/headers`: cookies uložené v pamäti namiesto HTTP požiadavky. */
const jar = new Map<string, string>();

export function clearCookies() {
  jar.clear();
}

export async function cookies() {
  return {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  };
}

export async function headers() {
  return new Headers();
}
