export function Code({ children }: { children: string }) {
  return <pre className="code">{children.trim()}</pre>;
}

export function Output({ value }: { value: unknown }) {
  if (value === undefined) return null;
  return <pre className="out">{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>;
}
