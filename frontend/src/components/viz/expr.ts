/**
 * A tiny, safe evaluator for the math expressions visualization specs may contain
 * (e.g. a function graph "a*x^2 + 1" whose `a` comes from a slider).
 *
 * This is NOT JavaScript evaluation: only numbers, named variables, + - * / ^, parentheses,
 * and a whitelist of math functions/constants exist. Anything else fails to compile and the
 * expression is simply not drawn. Never feed AI output to eval()/Function() — use this.
 */

export type CompiledExpr = (vars: Record<string, number>) => number;

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sqrt: Math.sqrt, abs: Math.abs, log: Math.log10, ln: Math.log, exp: Math.exp,
  floor: Math.floor, ceil: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max, pow: Math.pow,
};

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI };

type Token = { kind: 'num'; value: number } | { kind: 'name'; value: string } | { kind: 'op'; value: string };

function tokenize(src: string): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      const match = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!match) return null;
      tokens.push({ kind: 'num', value: Number(match[0]) });
      i += match[0].length;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const match = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(src.slice(i))!;
      tokens.push({ kind: 'name', value: match[0] });
      i += match[0].length;
      continue;
    }
    if ('+-*/^(),'.includes(ch)) {
      tokens.push({ kind: 'op', value: ch });
      i++;
      continue;
    }
    return null; // unsupported character
  }
  return tokens;
}

/** Compile an expression to a function of its variables. Returns null when invalid. */
export function compileExpression(source: string): CompiledExpr | null {
  if (typeof source !== 'string' || !source.trim() || source.length > 200) return null;
  const tokens = tokenize(source);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const takeOp = (value: string) => {
    const t = tokens[pos];
    if (t && t.kind === 'op' && t.value === value) { pos++; return true; }
    return false;
  };

  type Node = (vars: Record<string, number>) => number;

  function parseExpr(depth: number): Node | null {
    if (depth > 40) return null;
    const first = parseTerm(depth);
    if (!first) return null;
    let acc: Node = first;
    for (;;) {
      if (takeOp('+')) {
        const right = parseTerm(depth); if (!right) return null;
        const l: Node = acc; acc = (v) => l(v) + right(v);
      } else if (takeOp('-')) {
        const right = parseTerm(depth); if (!right) return null;
        const l: Node = acc; acc = (v) => l(v) - right(v);
      } else break;
    }
    return acc;
  }

  function parseTerm(depth: number): Node | null {
    const first = parseUnary(depth);
    if (!first) return null;
    let acc: Node = first;
    for (;;) {
      if (takeOp('*')) {
        const right = parseUnary(depth); if (!right) return null;
        const l: Node = acc; acc = (v) => l(v) * right(v);
      } else if (takeOp('/')) {
        const right = parseUnary(depth); if (!right) return null;
        const l: Node = acc; acc = (v) => l(v) / right(v);
      } else break;
    }
    return acc;
  }

  function parseUnary(depth: number): Node | null {
    if (takeOp('-')) {
      const operand = parseUnary(depth); if (!operand) return null;
      return (v) => -operand(v);
    }
    if (takeOp('+')) return parseUnary(depth);
    return parsePower(depth);
  }

  function parsePower(depth: number): Node | null {
    const base = parseAtom(depth);
    if (!base) return null;
    if (takeOp('^')) {
      const exponent = parseUnary(depth); // right-associative
      if (!exponent) return null;
      return (v) => Math.pow(base(v), exponent(v));
    }
    return base;
  }

  function parseAtom(depth: number): Node | null {
    const t = peek();
    if (!t) return null;
    if (t.kind === 'num') { pos++; const n = t.value; return () => n; }
    if (t.kind === 'op' && t.value === '(') {
      pos++;
      const inner = parseExpr(depth + 1);
      if (!inner || !takeOp(')')) return null;
      return inner;
    }
    if (t.kind === 'name') {
      pos++;
      const name = t.value;
      if (takeOp('(')) {
        const fn = FUNCTIONS[name];
        if (!fn) return null;
        const args: Node[] = [];
        if (!takeOp(')')) {
          for (;;) {
            const arg = parseExpr(depth + 1); if (!arg) return null;
            args.push(arg);
            if (takeOp(')')) break;
            if (!takeOp(',')) return null;
            if (args.length > 6) return null;
          }
        }
        return (v) => fn(...args.map((a) => a(v)));
      }
      if (name in CONSTANTS) { const c = CONSTANTS[name]; return () => c; }
      return (v) => {
        const value = v[name];
        return typeof value === 'number' ? value : NaN;
      };
    }
    return null;
  }

  const root = parseExpr(0);
  if (!root || pos !== tokens.length) return null;
  return (vars) => {
    try {
      const out = root(vars);
      return typeof out === 'number' ? out : NaN;
    } catch {
      return NaN;
    }
  };
}
