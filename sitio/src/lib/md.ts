/** Convierte el Markdown del manual y de los parches (siempre el mismo dialecto pequeño) en bloques que pinta <Bloques>. */
export type Signo = 'si' | 'no' | null;
export type Bloque =
  | { t: 'h2'; id: string; texto: string; signo: Signo }
  | { t: 'ficha'; id: string; nombre: string; datos: string[]; dentro: Bloque[] }
  | { t: 'p'; texto: string }
  | { t: 'ul'; items: { texto: string; signo: Signo }[] }
  | { t: 'ol'; items: string[] }
  | { t: 'img'; id: string; ext: string; alt: string };

export const ancla = (t: string) =>
  t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const signo = (t: string): { signo: Signo; texto: string } => {
  const m = /^(✅|❌)\s*([^]*)$/.exec(t);
  return m ? { signo: m[1] === '✅' ? 'si' : 'no', texto: m[2] } : { signo: null, texto: t };
};

const clase = (l: string) => (l.startsWith('- ') ? 'ul' : /^\d+\. /.test(l) ? 'ol' : 'p');

export function bloques(md: string): Bloque[] {
  const raiz: Bloque[] = [];
  let donde = raiz;
  let deSerie: Signo = null; // «## ✅ A favor»: todo lo de debajo es a favor
  const usados = new Map<string, number>();
  const id = (t: string) => {
    const base = ancla(t);
    const n = (usados.get(base) ?? 0) + 1;
    usados.set(base, n);
    return n > 1 ? `${base}-${n}` : base;
  };

  for (const trozo of md.replace(/\r/g, '').split('\n---\n')[0].split(/\n{2,}/)) {
    let lineas = trozo.split('\n').filter((l) => l.trim());
    while (lineas.length) {
      const l = lineas[0];
      const img = /^!\[([^\]]*)\]\([^)]*\/([\w-]+)\.(\w+)\)$/.exec(l);
      let n = 1;
      if (l.startsWith('# ')) {
        // El título lo pone la página.
      } else if (l.startsWith('## ')) {
        const s = signo(l.slice(3));
        deSerie = s.signo;
        donde = raiz;
        raiz.push({ t: 'h2', id: id(s.texto), ...s });
      } else if (l.startsWith('### ')) {
        const [nombre, ...datos] = l.slice(4).split(' · ');
        const dentro: Bloque[] = [];
        raiz.push({ t: 'ficha', id: id(nombre), nombre, datos, dentro });
        donde = dentro;
      } else if (img) {
        // Las láminas y los clips van a todo el ancho, no metidos en la ficha de una unidad.
        raiz.push({ t: 'img', alt: img[1], id: img[2], ext: img[3] });
      } else {
        const tipo = clase(l);
        while (n < lineas.length && clase(lineas[n]) === tipo && !/^(#|!\[)/.test(lineas[n])) n++;
        const suyas = lineas.slice(0, n);
        if (tipo === 'ul') {
          donde.push({ t: 'ul', items: suyas.map((x) => { const s = signo(x.slice(2)); return { texto: s.texto, signo: s.signo ?? deSerie }; }) });
        } else if (tipo === 'ol') donde.push({ t: 'ol', items: suyas.map((x) => x.replace(/^\d+\. /, '')) });
        // Un párrafo que abre en negrita ya no habla de la unidad de arriba: sale de su ficha.
        else (l.startsWith('**') ? (donde = raiz) : donde).push({ t: 'p', texto: suyas.map((x) => x.trimEnd()).join('\n') });
      }
      lineas = lineas.slice(n);
    }
  }
  return raiz;
}
